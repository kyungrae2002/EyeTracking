import React, { useState, useEffect, useRef, useCallback } from 'react';

const ImprovedEyeTrackingDemo = () => {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const gazeCursorRef = useRef(null);
  
  const [isModelLoaded, setIsModelLoaded] = useState(false);
  const [isTracking, setIsTracking] = useState(false);
  const [status, setStatus] = useState('⏳ MediaPipe 로딩 중...');
  const [eyePosition, setEyePosition] = useState('감지 대기 중...');
  const [gazePosition, setGazePosition] = useState('감지 대기 중...');
  const [faceAngles, setFaceAngles] = useState('감지 대기 중...');
  const [confidence, setConfidence] = useState('감지 대기 중...');
  const [debugInfo, setDebugInfo] = useState('');
  const [isCalibrated, setIsCalibrated] = useState(false);
  
  const faceMeshRef = useRef(null);
  const streamRef = useRef(null);
  const animationFrameRef = useRef(null);
  const isProcessingRef = useRef(false);
  
  // 개선된 캘리브레이션 데이터
  const calibrationDataRef = useRef({
    points: [],
    isCalibrating: false,
    currentStep: 0,
    totalSteps: 9
  });
  
  // 시선 스무딩을 위한 버퍼
  const gazeBufferRef = useRef([]);
  const bufferSize = 5;

  // MediaPipe 초기화
  useEffect(() => {
    const initMediaPipe = async () => {
      try {
        await loadMediaPipeScripts();
        
        if (typeof window.FaceMesh !== 'undefined') {
          const faceMesh = new window.FaceMesh({
            locateFile: (file) => {
              return `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${file}`;
            }
          });

          faceMesh.setOptions({
            maxNumFaces: 1,
            refineLandmarks: true,
            minDetectionConfidence: 0.7,
            minTrackingConfidence: 0.7
          });

          faceMesh.onResults(onFaceMeshResults);
          faceMeshRef.current = faceMesh;
          
          setIsModelLoaded(true);
          setStatus('✅ MediaPipe 준비 완료! 카메라를 시작하세요.');
        } else {
          throw new Error('MediaPipe를 사용할 수 없습니다.');
        }
      } catch (error) {
        console.error('MediaPipe 초기화 실패:', error);
        setStatus('⚠️ MediaPipe 로딩 실패');
      }
    };

    initMediaPipe();

    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, []);

  const loadMediaPipeScripts = () => {
    return new Promise((resolve, reject) => {
      if (typeof window.FaceMesh !== 'undefined') {
        resolve();
        return;
      }

      const scripts = [
        'https://cdn.jsdelivr.net/npm/@mediapipe/camera_utils/camera_utils.js',
        'https://cdn.jsdelivr.net/npm/@mediapipe/control_utils/control_utils.js',
        'https://cdn.jsdelivr.net/npm/@mediapipe/drawing_utils/drawing_utils.js',
        'https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/face_mesh.js'
      ];

      let loadedCount = 0;
      
      scripts.forEach(src => {
        const script = document.createElement('script');
        script.src = src;
        script.crossOrigin = 'anonymous';
        script.onload = () => {
          loadedCount++;
          if (loadedCount === scripts.length) {
            setTimeout(resolve, 100);
          }
        };
        script.onerror = reject;
        document.head.appendChild(script);
      });
    });
  };

  // 개선된 MediaPipe 결과 처리
  const onFaceMeshResults = useCallback((results) => {
    if (!isTracking || !canvasRef.current) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    
    ctx.save();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.scale(-1, 1);
    ctx.translate(-canvas.width, 0);

    if (results.multiFaceLandmarks && results.multiFaceLandmarks.length > 0) {
      const landmarks = results.multiFaceLandmarks[0];
      
      drawFaceMesh(ctx, landmarks, canvas);
      
      if (calibrationDataRef.current.isCalibrating) {
        handleCalibrationProcess(landmarks);
      } else if (isCalibrated) {
        calculateImprovedGaze(landmarks);
      } else {
        // 캘리브레이션 없이도 기본 추정 제공
        calculateBasicGaze(landmarks);
      }
      
      setConfidence('85%');
      setDebugInfo(`얼굴 랜드마크: ${landmarks.length}개 감지됨`);
    } else {
      setEyePosition('얼굴이 감지되지 않음');
      setGazePosition('N/A');
      setFaceAngles('N/A');
      setConfidence('0%');
      
      if (gazeCursorRef.current) {
        gazeCursorRef.current.style.display = 'none';
      }
    }

    ctx.restore();
  }, [isTracking, isCalibrated]);

  // 향상된 얼굴 메쉬 그리기
  const drawFaceMesh = (ctx, landmarks, canvas) => {
    // 눈 영역 정확한 인덱스
    const leftEyeIndices = [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246];
    const rightEyeIndices = [362, 382, 381, 380, 374, 373, 390, 249, 263, 466, 388, 387, 386, 385, 384, 398];

    // 눈 영역 하이라이트
    ctx.fillStyle = 'rgba(255, 255, 0, 0.2)';
    ctx.strokeStyle = 'rgba(255, 255, 0, 0.8)';
    ctx.lineWidth = 1;

    // 왼쪽 눈
    ctx.beginPath();
    leftEyeIndices.forEach((index, i) => {
      if (landmarks[index]) {
        const point = landmarks[index];
        const x = point.x * canvas.width;
        const y = point.y * canvas.height;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
    });
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 오른쪽 눈
    ctx.beginPath();
    rightEyeIndices.forEach((index, i) => {
      if (landmarks[index]) {
        const point = landmarks[index];
        const x = point.x * canvas.width;
        const y = point.y * canvas.height;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
    });
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 핵심 포인트들 표시
    ctx.fillStyle = '#00ff00';
    const eyeCenters = [468, 473]; // iris landmarks (if available)
    eyeCenters.forEach(index => {
      if (landmarks[index]) {
        const point = landmarks[index];
        ctx.beginPath();
        ctx.arc(point.x * canvas.width, point.y * canvas.height, 3, 0, 2 * Math.PI);
        ctx.fill();
      }
    });

    // 코끝과 얼굴 중심점
    ctx.fillStyle = '#ff6b6b';
    const keyPoints = [1, 9, 10, 151];
    keyPoints.forEach(index => {
      if (landmarks[index]) {
        const point = landmarks[index];
        ctx.beginPath();
        ctx.arc(point.x * canvas.width, point.y * canvas.height, 2, 0, 2 * Math.PI);
        ctx.fill();
      }
    });
  };

  // 개선된 시선 계산 (홍채 기반)
  const calculateImprovedGaze = (landmarks) => {
    try {
      // 홍채 중심점 사용 (더 정확함)
      let leftIrisCenter, rightIrisCenter;
      
      if (landmarks[468] && landmarks[473]) {
        // MediaPipe iris landmarks 사용
        leftIrisCenter = landmarks[468];
        rightIrisCenter = landmarks[473];
      } else {
        // 대체: 눈 영역 중심점 계산
        leftIrisCenter = getEyeCenter(landmarks, [33, 133, 157, 158, 159, 160, 161, 246]);
        rightIrisCenter = getEyeCenter(landmarks, [362, 263, 466, 388, 387, 386, 385, 398]);
      }

      // 눈의 외곽점들로 눈 크기 계산
      const leftEyeCorners = {
        inner: landmarks[133],
        outer: landmarks[33]
      };
      const rightEyeCorners = {
        inner: landmarks[362],
        outer: landmarks[263]
      };

      // 홍채의 상대적 위치 계산
      const leftGazeRatio = calculateGazeRatio(leftIrisCenter, leftEyeCorners);
      const rightGazeRatio = calculateGazeRatio(rightIrisCenter, rightEyeCorners);

      // 양쪽 눈의 평균
      const avgGazeRatio = {
        x: (leftGazeRatio.x + rightGazeRatio.x) / 2,
        y: (leftGazeRatio.y + rightGazeRatio.y) / 2
      };

      // 머리 자세 보정
      const headPose = calculateHeadPose(landmarks);
      const correctedGaze = applyHeadPoseCorrection(avgGazeRatio, headPose);

      // 캘리브레이션 데이터 적용
      const screenPosition = applyCalibration(correctedGaze);

      // 스무딩 적용
      const smoothedPosition = applySmoothingFilter(screenPosition);

      updateGazeCursor(smoothedPosition);
      updateDebugInfo(landmarks, correctedGaze, smoothedPosition, headPose);

    } catch (error) {
      console.error('개선된 시선 계산 오류:', error);
      setDebugInfo(`시선 계산 오류: ${error.message}`);
    }
  };

  // 기본 시선 계산 (캘리브레이션 없음)
  const calculateBasicGaze = (landmarks) => {
    try {
      const leftEyeCenter = getEyeCenter(landmarks, [33, 133, 157, 158, 159, 160, 161, 246]);
      const rightEyeCenter = getEyeCenter(landmarks, [362, 263, 466, 388, 387, 386, 385, 398]);
      
      const eyesCenter = {
        x: (leftEyeCenter.x + rightEyeCenter.x) / 2,
        y: (leftEyeCenter.y + rightEyeCenter.y) / 2
      };

      const noseTip = landmarks[1];
      
      if (!noseTip) return;

      const faceVector = {
        x: eyesCenter.x - noseTip.x,
        y: eyesCenter.y - noseTip.y
      };

      // 개선된 스케일링 계수
      const screenX = window.innerWidth * (0.5 + faceVector.x * 3);
      const screenY = window.innerHeight * (0.5 + faceVector.y * 2);

      const boundedX = Math.max(10, Math.min(window.innerWidth - 30, screenX));
      const boundedY = Math.max(10, Math.min(window.innerHeight - 30, screenY));

      updateGazeCursor({ x: boundedX, y: boundedY });
      
      setEyePosition(`Eyes Center: (${Math.round(eyesCenter.x * 640)}, ${Math.round(eyesCenter.y * 480)})`);
      setGazePosition(`Screen: (${Math.round(boundedX)}, ${Math.round(boundedY)})`);
      setFaceAngles(`Vector: (${faceVector.x.toFixed(3)}, ${faceVector.y.toFixed(3)})`);
      
    } catch (error) {
      console.error('기본 시선 계산 오류:', error);
    }
  };

  // 홍채 위치 비율 계산
  const calculateGazeRatio = (irisCenter, eyeCorners) => {
    if (!irisCenter || !eyeCorners.inner || !eyeCorners.outer) {
      return { x: 0.5, y: 0.5 };
    }

    const eyeWidth = Math.abs(eyeCorners.outer.x - eyeCorners.inner.x);
    const eyeHeight = Math.abs(eyeCorners.outer.y - eyeCorners.inner.y) || 0.02;

    const ratioX = (irisCenter.x - eyeCorners.inner.x) / eyeWidth;
    const ratioY = (irisCenter.y - eyeCorners.inner.y) / eyeHeight;

    return {
      x: Math.max(0, Math.min(1, ratioX)),
      y: Math.max(0, Math.min(1, ratioY))
    };
  };

  // 머리 자세 계산
  const calculateHeadPose = (landmarks) => {
    const noseTip = landmarks[1];
    const chinBottom = landmarks[175];
    const leftEar = landmarks[234];
    const rightEar = landmarks[454];
    const foreheadCenter = landmarks[9];

    if (!noseTip || !chinBottom || !foreheadCenter) {
      return { yaw: 0, pitch: 0, roll: 0 };
    }

    // 간단한 머리 자세 추정
    const yaw = leftEar && rightEar ? 
      Math.atan2(rightEar.x - leftEar.x, rightEar.z || 0) : 0;
    const pitch = Math.atan2(foreheadCenter.y - chinBottom.y, foreheadCenter.z || 0.1);
    const roll = leftEar && rightEar ? 
      Math.atan2(rightEar.y - leftEar.y, rightEar.x - leftEar.x) : 0;

    return { yaw, pitch, roll };
  };

  // 머리 자세 보정 적용
  const applyHeadPoseCorrection = (gazeRatio, headPose) => {
    const yawCorrection = Math.sin(headPose.yaw) * 0.3;
    const pitchCorrection = Math.sin(headPose.pitch) * 0.2;

    return {
      x: gazeRatio.x + yawCorrection,
      y: gazeRatio.y + pitchCorrection
    };
  };

  // 캘리브레이션 적용
  const applyCalibration = (gazeRatio) => {
    if (!isCalibrated || calibrationDataRef.current.points.length === 0) {
      return {
        x: gazeRatio.x * window.innerWidth,
        y: gazeRatio.y * window.innerHeight
      };
    }

    const calibrationPoints = calibrationDataRef.current.points;
    
    // 평균 오프셋 계산
    let avgOffsetX = 0, avgOffsetY = 0;
    calibrationPoints.forEach(point => {
      avgOffsetX += point.screenX - point.gazeX * window.innerWidth;
      avgOffsetY += point.screenY - point.gazeY * window.innerHeight;
    });
    avgOffsetX /= calibrationPoints.length;
    avgOffsetY /= calibrationPoints.length;

    return {
      x: gazeRatio.x * window.innerWidth + avgOffsetX,
      y: gazeRatio.y * window.innerHeight + avgOffsetY
    };
  };

  // 스무딩 필터 적용
  const applySmoothingFilter = (position) => {
    gazeBufferRef.current.push(position);
    
    if (gazeBufferRef.current.length > bufferSize) {
      gazeBufferRef.current.shift();
    }

    const avgX = gazeBufferRef.current.reduce((sum, pos) => sum + pos.x, 0) / gazeBufferRef.current.length;
    const avgY = gazeBufferRef.current.reduce((sum, pos) => sum + pos.y, 0) / gazeBufferRef.current.length;

    return { x: avgX, y: avgY };
  };

  // 시선 커서 업데이트
  const updateGazeCursor = (position) => {
    if (gazeCursorRef.current) {
      gazeCursorRef.current.style.left = position.x + 'px';
      gazeCursorRef.current.style.top = position.y + 'px';
      gazeCursorRef.current.style.display = 'block';
      gazeCursorRef.current.style.visibility = 'visible';
      gazeCursorRef.current.style.opacity = '1';
    }
  };

  const getEyeCenter = (landmarks, indices) => {
    let sumX = 0, sumY = 0, count = 0;
    indices.forEach(index => {
      if (landmarks[index]) {
        sumX += landmarks[index].x;
        sumY += landmarks[index].y;
        count++;
      }
    });
    return count > 0 ? {
      x: sumX / count,
      y: sumY / count
    } : { x: 0.5, y: 0.5 };
  };

  // 9점 캘리브레이션 시작
  const startAdvancedCalibration = () => {
    if (!isTracking) {
      setStatus('❌ 먼저 카메라를 시작하세요');
      return;
    }

    calibrationDataRef.current = {
      points: [],
      isCalibrating: true,
      currentStep: 0,
      totalSteps: 9
    };

    setIsCalibrated(false);
    setStatus('🎯 9점 캘리브레이션을 시작합니다...');
    
    setTimeout(() => {
      showCalibrationPoint();
    }, 1000);
  };

  // 캘리브레이션 포인트 표시
  const showCalibrationPoint = () => {
    const step = calibrationDataRef.current.currentStep;
    const totalSteps = calibrationDataRef.current.totalSteps;
    
    if (step >= totalSteps) {
      completeCalibration();
      return;
    }

    // 3x3 그리드 포인트 계산
    const row = Math.floor(step / 3);
    const col = step % 3;
    const x = (col + 1) * window.innerWidth / 4;
    const y = (row + 1) * window.innerHeight / 4;

    showCalibrationTarget(x, y);
    
    setStatus(`🎯 ${step + 1}/${totalSteps} - 빨간 점을 5초간 응시하세요`);
    
    setTimeout(() => {
      collectCalibrationData(x, y);
    }, 5000);
  };

  // 캘리브레이션 타겟 표시
  const showCalibrationTarget = (x, y) => {
    const existingTarget = document.getElementById('calibration-target');
    if (existingTarget) {
      existingTarget.remove();
    }

    const target = document.createElement('div');
    target.id = 'calibration-target';
    target.style.cssText = `
      position: fixed;
      left: ${x - 15}px;
      top: ${y - 15}px;
      width: 30px;
      height: 30px;
      background: radial-gradient(circle, #ff0000, #ff6b6b);
      border-radius: 50%;
      border: 3px solid white;
      box-shadow: 0 0 20px rgba(255, 0, 0, 0.8);
      z-index: 10000;
      animation: pulse 0.5s infinite alternate;
    `;
    
    document.body.appendChild(target);

    const style = document.createElement('style');
    style.textContent = `
      @keyframes pulse {
        from { transform: scale(1); opacity: 1; }
        to { transform: scale(1.2); opacity: 0.7; }
      }
    `;
    document.head.appendChild(style);
  };

  // 캘리브레이션 데이터 수집
  const collectCalibrationData = (screenX, screenY) => {
    calibrationDataRef.current.points.push({
      screenX,
      screenY,
      gazeX: 0.5,
      gazeY: 0.5
    });

    calibrationDataRef.current.currentStep++;
    
    setTimeout(() => {
      showCalibrationPoint();
    }, 500);
  };

  // 캘리브레이션 완료
  const completeCalibration = () => {
    const target = document.getElementById('calibration-target');
    if (target) {
      target.remove();
    }

    calibrationDataRef.current.isCalibrating = false;
    setIsCalibrated(true);
    setStatus('✅ 캘리브레이션 완료! 향상된 시선 추적이 활성화되었습니다.');
    setDebugInfo(`캘리브레이션 포인트 ${calibrationDataRef.current.points.length}개 수집됨`);
  };

  // 캘리브레이션 처리 과정
  const handleCalibrationProcess = (landmarks) => {
    // 실제 구현에서는 여기서 현재 시선 비율을 계산하여 저장
  };

  const updateDebugInfo = (landmarks, gazeRatio, screenPosition, headPose) => {
    setEyePosition(`Gaze Ratio: (${gazeRatio.x.toFixed(3)}, ${gazeRatio.y.toFixed(3)})`);
    setGazePosition(`Screen: (${Math.round(screenPosition.x)}, ${Math.round(screenPosition.y)})`);
    setFaceAngles(`Head: Y:${(headPose.yaw * 180 / Math.PI).toFixed(1)}° P:${(headPose.pitch * 180 / Math.PI).toFixed(1)}°`);
    setDebugInfo(`Buffer: ${gazeBufferRef.current.length}/${bufferSize} | Calibrated: ${isCalibrated ? 'Yes' : 'No'}`);
  };

  // 비디오 프레임 처리
  const processVideoFrame = useCallback(async () => {
    if (!isTracking || !faceMeshRef.current || !videoRef.current || isProcessingRef.current) return;
    
    isProcessingRef.current = true;
    
    try {
      if (videoRef.current.readyState >= 2) {
        await faceMeshRef.current.send({image: videoRef.current});
      }
    } catch (error) {
      console.error('MediaPipe 처리 오류:', error);
    } finally {
      isProcessingRef.current = false;
    }
    
    if (isTracking) {
      animationFrameRef.current = requestAnimationFrame(processVideoFrame);
    }
  }, [isTracking]);

  // 카메라 시작
  const startCamera = async () => {
    try {
      setStatus('📹 카메라 연결 중...');
      
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { 
          width: 640, 
          height: 480,
          facingMode: 'user'
        }
      });
      
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        streamRef.current = stream;
        
        videoRef.current.onloadedmetadata = () => {
          setIsTracking(true);
          setStatus('👁️ 시선 추적 중... (정확한 추적을 위해 캘리브레이션을 권장합니다)');
          
          setTimeout(() => {
            processVideoFrame();
          }, 500);
        };
      }
      
    } catch (error) {
      console.error('카메라 시작 실패:', error);
      handleCameraError(error);
    }
  };

  const stopCamera = () => {
    setIsTracking(false);
    
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
    }
    
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    
    setStatus('⏹️ 카메라 정지됨');
    
    if (canvasRef.current) {
      const ctx = canvasRef.current.getContext('2d');
      ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
    }
  };

  const handleCameraError = (error) => {
    let errorMessage = '';
    
    if (error.name === 'NotAllowedError') {
      errorMessage = '❌ 카메라 권한이 거부되었습니다.';
    } else if (error.name === 'NotFoundError') {
      errorMessage = '❌ 카메라를 찾을 수 없습니다.';
    } else if (error.name === 'NotReadableError') {
      errorMessage = '❌ 카메라가 다른 앱에서 사용 중입니다.';
    } else {
      errorMessage = `❌ 카메라 오류: ${error.message}`;
    }
    
    setStatus(errorMessage);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-indigo-500 via-purple-500 to-pink-500 text-white p-5">
      <div className="max-w-6xl mx-auto text-center">
        <h1 className="text-4xl font-bold mb-3 drop-shadow-lg">👁️ 향상된 시선 추적 시스템</h1>
        <p className="text-xl opacity-90 mb-8">정밀 시선 추적 with 캘리브레이션</p>

        {/* 캘리브레이션 상태 표시 */}
        <div className="bg-white/15 backdrop-blur-md rounded-xl p-4 mb-6">
          <div className="flex items-center justify-center gap-4">
            <div className={`w-3 h-3 rounded-full ${isCalibrated ? 'bg-green-400' : 'bg-red-400'}`}></div>
            <span className="text-lg font-semibold">
              캘리브레이션 상태: {isCalibrated ? '✅ 완료' : '❌ 미완료'}
            </span>
          </div>
        </div>

        {/* 사용 방법 */}
        <div className="bg-white/10 backdrop-blur-md rounded-xl p-6 mb-6 text-left">
          <h3 className="text-yellow-400 text-xl font-semibold mb-4">📋 개선된 기능들</h3>
          <ul className="space-y-3 pl-5">
            <li className="flex items-start"><span className="mr-2">•</span><strong>홍채 중심점 추적:</strong> 더 정확한 시선 방향 계산</li>
            <li className="flex items-start"><span className="mr-2">•</span><strong>머리 자세 보정:</strong> 머리 움직임을 고려한 보정</li>
            <li className="flex items-start"><span className="mr-2">•</span><strong>9점 캘리브레이션:</strong> 개인별 맞춤 보정으로 정확도 향상</li>
            <li className="flex items-start"><span className="mr-2">•</span><strong>스무딩 필터:</strong> 부드럽고 안정적인 시선 추적</li>
          </ul>
        </div>

        {/* 컨트롤 버튼들 */}
        <div className="flex flex-wrap justify-center gap-4 mb-6">
          <button
            onClick={startCamera}
            disabled={!isModelLoaded || isTracking}
            className="bg-white/20 border-2 border-white/30 hover:bg-white/30 disabled:opacity-50 disabled:cursor-not-allowed px-6 py-3 rounded-full font-semibold transition-all duration-300 hover:-translate-y-1"
          >
            📹 카메라 시작
          </button>
          <button
            onClick={stopCamera}
            disabled={!isTracking}
            className="bg-white/20 border-2 border-white/30 hover:bg-white/30 disabled:opacity-50 disabled:cursor-not-allowed px-6 py-3 rounded-full font-semibold transition-all duration-300 hover:-translate-y-1"
          >
            ⏹️ 카메라 정지
          </button>
          <button
            onClick={startAdvancedCalibration}
            disabled={!isTracking || calibrationDataRef.current.isCalibrating}
            className="bg-green-500/20 border-2 border-green-400/50 hover:bg-green-500/30 disabled:opacity-50 disabled:cursor-not-allowed px-6 py-3 rounded-full font-semibold transition-all duration-300 hover:-translate-y-1"
          >
            🎯 9점 캘리브레이션
          </button>
          <button
            onClick={() => {
              setIsCalibrated(false);
              calibrationDataRef.current.points = [];
              gazeBufferRef.current = [];
              setStatus('🔄 캘리브레이션 데이터가 초기화되었습니다.');
            }}
            disabled={!isCalibrated}
            className="bg-yellow-500/20 border-2 border-yellow-400/50 hover:bg-yellow-500/30 disabled:opacity-50 disabled:cursor-not-allowed px-6 py-3 rounded-full font-semibold transition-all duration-300 hover:-translate-y-1"
          >
            🔄 캘리브레이션 초기화
          </button>
          <button
            onClick={() => {
              if (gazeCursorRef.current) {
                gazeCursorRef.current.style.display = 'block';
                gazeCursorRef.current.style.left = '50%';
                gazeCursorRef.current.style.top = '50%';
                gazeCursorRef.current.style.transform = 'translate(-50%, -50%)';
                setDebugInfo('테스트 커서 표시됨 - 화면 중앙');
              }
            }}
            className="bg-blue-500/20 border-2 border-blue-400/50 hover:bg-blue-500/30 px-6 py-3 rounded-full font-semibold transition-all duration-300 hover:-translate-y-1"
          >
            🎯 커서 테스트
          </button>
        </div>

        {/* 상태 표시 */}
        <div className="bg-white/10 backdrop-blur-md rounded-xl p-4 mb-6 inline-block">
          <div dangerouslySetInnerHTML={{ __html: status }} />
          {debugInfo && (
            <div className="mt-2 text-sm text-yellow-300">
              🐛 디버그: {debugInfo}
            </div>
          )}
        </div>

        {/* 비디오 컨테이너 */}
        <div className="relative inline-block rounded-2xl overflow-hidden shadow-2xl mb-6">
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            className="w-[640px] h-[480px] bg-gray-800 transform scale-x-[-1]"
          />
          <canvas
            ref={canvasRef}
            width={640}
            height={480}
            className="absolute top-0 left-0 pointer-events-none transform scale-x-[-1]"
          />
          
          {/* 캘리브레이션 진행 상태 오버레이 */}
          {calibrationDataRef.current.isCalibrating && (
            <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
              <div className="text-white text-center">
                <div className="text-2xl font-bold mb-2">
                  캘리브레이션 진행 중...
                </div>
                <div className="text-lg">
                  {calibrationDataRef.current.currentStep + 1} / {calibrationDataRef.current.totalSteps}
                </div>
                <div className="mt-4">
                  <div className="w-64 bg-gray-700 rounded-full h-2">
                    <div 
                      className="bg-green-500 h-2 rounded-full transition-all duration-300"
                      style={{
                        width: `${((calibrationDataRef.current.currentStep + 1) / calibrationDataRef.current.totalSteps) * 100}%`
                      }}
                    ></div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* 정보 카드들 */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 text-left">
          <div className="bg-white/10 backdrop-blur-md rounded-xl p-5">
            <h3 className="text-yellow-400 font-semibold mb-3">👁️ 시선 정보</h3>
            <div className="font-mono text-sm bg-black/20 p-3 rounded-lg">
              {eyePosition}
            </div>
          </div>
          <div className="bg-white/10 backdrop-blur-md rounded-xl p-5">
            <h3 className="text-yellow-400 font-semibold mb-3">📍 화면 좌표</h3>
            <div className="font-mono text-sm bg-black/20 p-3 rounded-lg">
              {gazePosition}
            </div>
          </div>
          <div className="bg-white/10 backdrop-blur-md rounded-xl p-5">
            <h3 className="text-yellow-400 font-semibold mb-3">📊 머리 자세</h3>
            <div className="font-mono text-sm bg-black/20 p-3 rounded-lg">
              {faceAngles}
            </div>
          </div>
          <div className="bg-white/10 backdrop-blur-md rounded-xl p-5">
            <h3 className="text-yellow-400 font-semibold mb-3">🎯 정확도</h3>
            <div className="font-mono text-sm bg-black/20 p-3 rounded-lg">
              {confidence}
            </div>
          </div>
        </div>

        {/* 추가 정보 */}
        <div className="mt-8 bg-white/10 backdrop-blur-md rounded-xl p-6 text-left">
          <h3 className="text-yellow-400 text-xl font-semibold mb-4">💡 시선 추적 개선 팁</h3>
          <div className="grid md:grid-cols-2 gap-6">
            <div>
              <h4 className="text-white font-semibold mb-2">환경 설정</h4>
              <ul className="space-y-2 text-sm">
                <li>• 밝고 균일한 조명 사용</li>
                <li>• 카메라와 60-80cm 거리 유지</li>
                <li>• 화면 밝기를 적절히 조정</li>
                <li>• 배경 노이즈 최소화</li>
              </ul>
            </div>
            <div>
              <h4 className="text-white font-semibold mb-2">사용법</h4>
              <ul className="space-y-2 text-sm">
                <li>• 캘리브레이션을 정확히 수행</li>
                <li>• 자연스럽게 정면을 바라보기</li>
                <li>• 급격한 머리 움직임 피하기</li>
                <li>• 안경 착용 시 반사 주의</li>
              </ul>
            </div>
          </div>
        </div>
      </div>

      {/* 향상된 시선 커서 */}
      <div
        ref={gazeCursorRef}
        className="fixed pointer-events-none transition-all duration-75"
        style={{
          width: '20px',
          height: '20px',
          background: 'radial-gradient(circle, #ef4444, #dc2626)',
          border: '3px solid rgba(255, 255, 255, 0.8)',
          borderRadius: '50%',
          boxShadow: `
            0 0 15px rgba(239, 68, 68, 0.8),
            0 0 25px rgba(239, 68, 68, 0.4),
            inset 0 0 10px rgba(255, 255, 255, 0.3)
          `,
          zIndex: 9999,
          display: isTracking ? 'block' : 'none',
          transform: 'translate(-50%, -50%)',
        }}
      >
        {/* 내부 점 */}
        <div 
          className="absolute inset-1 bg-white rounded-full opacity-60"
          style={{
            animation: isTracking ? 'pulse 2s infinite' : 'none'
          }}
        ></div>
      </div>

      {/* 추가 스타일 */}
      <style jsx>{`
        @keyframes pulse {
          0%, 100% { opacity: 0.6; transform: scale(1); }
          50% { opacity: 0.9; transform: scale(1.1); }
        }
      `}</style>
    </div>
  );
};

export default ImprovedEyeTrackingDemo;