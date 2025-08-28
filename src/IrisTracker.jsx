import React, { useState, useEffect, useRef, useCallback } from 'react';

const IrisTracker = () => {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const gazeCursorRef = useRef(null);
  
  const [isModelLoaded, setIsModelLoaded] = useState(false);
  const [isTracking, setIsTracking] = useState(false);
  const [status, setStatus] = useState('⏳ MediaPipe Iris 로딩 중...');
  const [debugInfo, setDebugInfo] = useState('');
  const [eyeData, setEyeData] = useState('');
  const [sensitivity, setSensitivity] = useState(3.0);
  const [sensitivityY, setSensitivityY] = useState(4.0); // Y축은 기본적으로 더 민감하게
  const [calibrationMode, setCalibrationMode] = useState(false);
  const [calibrationOffsets, setCalibrationOffsets] = useState({ x: 0, y: 0 });
  
  const faceMeshRef = useRef(null);
  const streamRef = useRef(null);
  const animationFrameRef = useRef(null);
  const smoothedPositionRef = useRef({ x: 0, y: 0 });
  const smoothingFactor = 0.3; // 0에 가까울수록 부드러움
  
  // MediaPipe 스크립트 로딩 (Iris 포함)
  const loadMediaPipeScripts = () => {
    return new Promise((resolve, reject) => {
      if (typeof window.FaceMesh !== 'undefined') {
        console.log('✅ MediaPipe 이미 로드됨');
        resolve();
        return;
      }

      console.log('📦 MediaPipe Iris 스크립트 로딩 시작...');
      const scripts = [
        'https://cdn.jsdelivr.net/npm/@mediapipe/camera_utils/camera_utils.js',
        'https://cdn.jsdelivr.net/npm/@mediapipe/control_utils/control_utils.js', 
        'https://cdn.jsdelivr.net/npm/@mediapipe/drawing_utils/drawing_utils.js',
        'https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/face_mesh.js'
      ];

      let loadedCount = 0;
      
      scripts.forEach((src, index) => {
        const script = document.createElement('script');
        script.src = src;
        script.crossOrigin = 'anonymous';
        script.onload = () => {
          loadedCount++;
          console.log(`✅ 스크립트 로드 완료 (${loadedCount}/${scripts.length}): ${src.split('/').pop()}`);
          if (loadedCount === scripts.length) {
            console.log('🎉 모든 MediaPipe 스크립트 로드 완료!');
            setTimeout(resolve, 200);
          }
        };
        script.onerror = (e) => {
          console.error(`❌ 스크립트 로드 실패: ${src}`, e);
          reject(e);
        };
        document.head.appendChild(script);
      });
    });
  };

  // isTracking 상태 변화 추적
  useEffect(() => {
    console.log('🔄 isTracking 상태:', isTracking);
    
    if (isTracking && faceMeshRef.current && videoRef.current) {
      console.log('🚀 Iris 추적 루프 시작!');
      processVideoFrame();
    } else if (!isTracking && animationFrameRef.current) {
      console.log('⏹️ Iris 추적 루프 정지');
      cancelAnimationFrame(animationFrameRef.current);
    }
  }, [isTracking]);

  // MediaPipe 초기화 (Iris 모드)
  useEffect(() => {
    const initMediaPipe = async () => {
      try {
        console.log('🎬 MediaPipe Iris 초기화 시작...');
        await loadMediaPipeScripts();
        
        if (typeof window.FaceMesh !== 'undefined') {
          console.log('🔧 FaceMesh 인스턴스 생성 (Iris 모드)...');
          
          const faceMesh = new window.FaceMesh({
            locateFile: (file) => {
              const url = `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${file}`;
              console.log(`📁 파일 요청: ${url}`);
              return url;
            }
          });

          // Iris 추적을 위한 최적화된 설정
          faceMesh.setOptions({
            maxNumFaces: 1,
            refineLandmarks: true,        // ✨ 중요: Iris 랜드마크 활성화
            minDetectionConfidence: 0.5,
            minTrackingConfidence: 0.5
          });

          faceMesh.onResults(onFaceMeshResults);
          faceMeshRef.current = faceMesh;
          
          setIsModelLoaded(true);
          setStatus('✅ MediaPipe Iris 준비 완료! 카메라를 시작하세요.');
          console.log('🎉 MediaPipe Iris 초기화 완료!');
        } else {
          throw new Error('FaceMesh를 찾을 수 없습니다');
        }
      } catch (error) {
        console.error('💥 MediaPipe Iris 초기화 실패:', error);
        setStatus(`❌ MediaPipe Iris 초기화 실패: ${error.message}`);
      }
    };

    initMediaPipe();

    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, []);

  // MediaPipe 결과 처리 (Iris 전용)
  const onFaceMeshResults = useCallback((results) => {
    console.log('📊 MediaPipe Iris 결과 받음');
    
    if (!canvasRef.current) {
      console.log('❌ 캔버스 없음');
      return;
    }

    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    
    // 캔버스 클리어
    ctx.save();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.scale(-1, 1);
    ctx.translate(-canvas.width, 0);

    if (results.multiFaceLandmarks && results.multiFaceLandmarks.length > 0) {
      const landmarks = results.multiFaceLandmarks[0];
      console.log(`✅ 얼굴 감지됨! 랜드마크 개수: ${landmarks.length}`);
      
      // Iris 전용 그리기 및 추적
      drawIrisLandmarks(ctx, landmarks, canvas);
      calculateIrisGaze(landmarks);
      
      setDebugInfo(`Iris 추적 중, 랜드마크: ${landmarks.length}개`);
      
    } else {
      console.log('❌ 얼굴 감지 안됨');
      setDebugInfo('얼굴이 감지되지 않음');
      setEyeData('감지 대기 중...');
      
      // 커서 숨기기
      if (gazeCursorRef.current) {
        gazeCursorRef.current.style.display = 'none';
      }
    }

    ctx.restore();
  }, [isTracking, sensitivity, sensitivityY, calibrationOffsets]); // 의존성 배열에 sensitivityY 추가

  // Iris 랜드마크 그리기
  const drawIrisLandmarks = (ctx, landmarks, canvas) => {
    // Iris 전용 랜드마크 인덱스들
    const leftIrisIndices = [468, 469, 470, 471, 472];   // 왼쪽 홍채
    const rightIrisIndices = [473, 474, 475, 476, 477];  // 오른쪽 홍채
    
    // 눈 외곽선 (참조용)
    const leftEyeOutline = [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246];
    const rightEyeOutline = [362, 382, 381, 380, 374, 373, 390, 249, 263, 466, 388, 387, 386, 385, 384, 398];

    // 눈 외곽선 그리기 (연한 녹색)
    ctx.strokeStyle = 'rgba(0, 255, 0, 0.3)';
    ctx.lineWidth = 1;

    // 왼쪽 눈 외곽선
    ctx.beginPath();
    leftEyeOutline.forEach((index, i) => {
      if (landmarks[index]) {
        const point = landmarks[index];
        const x = point.x * canvas.width;
        const y = point.y * canvas.height;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
    });
    ctx.closePath();
    ctx.stroke();

    // 오른쪽 눈 외곽선
    ctx.beginPath();
    rightEyeOutline.forEach((index, i) => {
      if (landmarks[index]) {
        const point = landmarks[index];
        const x = point.x * canvas.width;
        const y = point.y * canvas.height;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
    });
    ctx.closePath();
    ctx.stroke();

    // Iris 포인트들 그리기 (빨간색으로 강조)
    ctx.fillStyle = '#ff0000';
    
    // 왼쪽 홍채 포인트들
    leftIrisIndices.forEach(index => {
      if (landmarks[index]) {
        const point = landmarks[index];
        ctx.beginPath();
        ctx.arc(point.x * canvas.width, point.y * canvas.height, 2, 0, 2 * Math.PI);
        ctx.fill();
      }
    });

    // 오른쪽 홍채 포인트들
    rightIrisIndices.forEach(index => {
      if (landmarks[index]) {
        const point = landmarks[index];
        ctx.beginPath();
        ctx.arc(point.x * canvas.width, point.y * canvas.height, 2, 0, 2 * Math.PI);
        ctx.fill();
      }
    });

    // Iris 중심점 표시 (더 큰 원으로)
    ctx.fillStyle = '#00ff00';
    const leftIrisCenter = getIrisCenter(landmarks, leftIrisIndices);
    const rightIrisCenter = getIrisCenter(landmarks, rightIrisIndices);

    if (leftIrisCenter) {
      ctx.beginPath();
      ctx.arc(leftIrisCenter.x * canvas.width, leftIrisCenter.y * canvas.height, 4, 0, 2 * Math.PI);
      ctx.fill();
    }

    if (rightIrisCenter) {
      ctx.beginPath();
      ctx.arc(rightIrisCenter.x * canvas.width, rightIrisCenter.y * canvas.height, 4, 0, 2 * Math.PI);
      ctx.fill();
    }
  };

  // Iris 중심점 계산
  const getIrisCenter = (landmarks, irisIndices) => {
    let sumX = 0, sumY = 0, count = 0;
    
    irisIndices.forEach(index => {
      if (landmarks[index]) {
        sumX += landmarks[index].x;
        sumY += landmarks[index].y;
        count++;
      }
    });
    
    if (count === 0) return null;
    
    return {
      x: sumX / count,
      y: sumY / count
    };
  };

  // Iris 기반 시선 추적 계산
  const calculateIrisGaze = (landmarks) => {
    try {
      console.log('👁️ Iris 기반 시선 계산 시작...');
      
      // Iris 중심점들
      const leftIrisCenter = getIrisCenter(landmarks, [468, 469, 470, 471, 472]);
      const rightIrisCenter = getIrisCenter(landmarks, [473, 474, 475, 476, 477]);

      if (!leftIrisCenter || !rightIrisCenter) {
        console.log('❌ Iris 중심점 감지 실패');
        return;
      }

      console.log('🔍 왼쪽 Iris 중심:', leftIrisCenter);
      console.log('🔍 오른쪽 Iris 중심:', rightIrisCenter);

      // 눈 경계 포인트들
      const leftEyeBounds = {
        outer: landmarks[33],   // 왼쪽 눈 바깥쪽
        inner: landmarks[133],  // 왼쪽 눈 안쪽
        top: landmarks[159],    // 위쪽
        bottom: landmarks[145]  // 아래쪽
      };

      const rightEyeBounds = {
        outer: landmarks[263],  // 오른쪽 눈 바깥쪽
        inner: landmarks[362],  // 오른쪽 눈 안쪽
        top: landmarks[386],    // 위쪽
        bottom: landmarks[374]  // 아래쪽
      };

      // 각 눈의 Iris 위치 비율 계산
      const leftGazeRatio = calculateIrisRatio(leftIrisCenter, leftEyeBounds);
      const rightGazeRatio = calculateIrisRatio(rightIrisCenter, rightEyeBounds);

      console.log('📊 왼쪽 Iris 비율:', leftGazeRatio);
      console.log('📊 오른쪽 Iris 비율:', rightGazeRatio);

      // 양쪽 눈의 평균
      const avgGazeRatio = {
        x: (leftGazeRatio.x + rightGazeRatio.x) / 2,
        y: (leftGazeRatio.y + rightGazeRatio.y) / 2
      };

      console.log('🎯 평균 Iris 비율:', avgGazeRatio);

      // 화면 좌표로 변환 (비디오 좌우반전 및 방향 보정)
      // X축: 좌우반전 보정 (1-x로 뒤집기)
      const normalizedX = 1 - avgGazeRatio.x; // 비디오가 미러링되어 있으므로 뒤집기
      // Y축: 위아래 방향 자연스럽게 유지
      const normalizedY = avgGazeRatio.y;
      
      // 캘리브레이션 오프셋 적용
      const adjustedX = normalizedX + calibrationOffsets.x;
      const adjustedY = normalizedY + calibrationOffsets.y;
      
      // X축과 Y축에 각각 다른 민감도 적용
      const screenX = window.innerWidth * ((adjustedX - 0.5) * sensitivity + 0.5);
      const screenY = window.innerHeight * ((adjustedY - 0.5) * sensitivityY + 0.5); // Y축 전용 민감도 사용

      console.log('🖥️ 계산된 화면 좌표:', { screenX, screenY });

      // 경계 제한
      const boundedX = Math.max(30, Math.min(window.innerWidth - 30, screenX));
      const boundedY = Math.max(30, Math.min(window.innerHeight - 30, screenY));

      // 커서 업데이트
      updateGazeCursor({ x: boundedX, y: boundedY });

      // 디버그 정보
      setEyeData(`L:(${leftGazeRatio.x.toFixed(2)},${leftGazeRatio.y.toFixed(2)}) R:(${rightGazeRatio.x.toFixed(2)},${rightGazeRatio.y.toFixed(2)}) 평균:(${avgGazeRatio.x.toFixed(2)},${avgGazeRatio.y.toFixed(2)})`);
      setDebugInfo(`정규화:(${normalizedX.toFixed(2)},${normalizedY.toFixed(2)}) → 화면:(${Math.round(boundedX)},${Math.round(boundedY)}) 민감도:X${sensitivity}x Y${sensitivityY}x`);
      
      console.log(`🔴 Iris 위치: 평균(${avgGazeRatio.x.toFixed(2)},${avgGazeRatio.y.toFixed(2)}) → 정규화(${normalizedX.toFixed(2)},${normalizedY.toFixed(2)}) → 화면(${Math.round(boundedX)}, ${Math.round(boundedY)})`);
      
    } catch (error) {
      console.error('💥 Iris 시선 계산 오류:', error);
      setDebugInfo(`Iris 계산 오류: ${error.message}`);
    }
  };

  // Iris 위치 비율 계산 (개선된 버전)
  const calculateIrisRatio = (irisCenter, eyeBounds) => {
    if (!irisCenter || !eyeBounds.outer || !eyeBounds.inner) {
      return { x: 0.5, y: 0.5 };
    }

    // 눈의 실제 크기 계산
    const eyeWidth = Math.abs(eyeBounds.outer.x - eyeBounds.inner.x);
    const eyeHeight = eyeBounds.top && eyeBounds.bottom ? 
      Math.abs(eyeBounds.top.y - eyeBounds.bottom.y) : eyeWidth * 0.5;

    // 눈의 기하학적 중심
    const eyeCenterX = (eyeBounds.outer.x + eyeBounds.inner.x) / 2;
    const eyeCenterY = eyeBounds.top && eyeBounds.bottom ? 
      (eyeBounds.top.y + eyeBounds.bottom.y) / 2 : irisCenter.y;

    // Iris의 상대적 위치 계산 (더 넓은 범위 허용)
    let ratioX = 0.5 + (irisCenter.x - eyeCenterX) / (eyeWidth * 0.8); // 0.8로 스케일 조정
    let ratioY = 0.5 + (irisCenter.y - eyeCenterY) / (eyeHeight * 0.8); // 0.8로 스케일 조정

    // 범위를 0.1~0.9로 제한하여 더 넓은 동작 범위 확보
    ratioX = Math.max(0.1, Math.min(0.9, ratioX));
    ratioY = Math.max(0.1, Math.min(0.9, ratioY));

    return { x: ratioX, y: ratioY };
  };

  // 커서 업데이트 (부드러운 이동 적용)
  const updateGazeCursor = (position) => {
    if (!gazeCursorRef.current) return;

    // 첫 번째 위치 설정
    if (smoothedPositionRef.current.x === 0 && smoothedPositionRef.current.y === 0) {
      smoothedPositionRef.current = { x: position.x, y: position.y };
    }

    // 부드러운 이동을 위한 선형 보간
    smoothedPositionRef.current.x += (position.x - smoothedPositionRef.current.x) * smoothingFactor;
    smoothedPositionRef.current.y += (position.y - smoothedPositionRef.current.y) * smoothingFactor;

    // 점 위치 업데이트
    gazeCursorRef.current.style.left = smoothedPositionRef.current.x + 'px';
    gazeCursorRef.current.style.top = smoothedPositionRef.current.y + 'px';
    gazeCursorRef.current.style.display = 'block';
    gazeCursorRef.current.style.visibility = 'visible';
    gazeCursorRef.current.style.opacity = '1';
    // 상세한 디버깅 정보
    const element = gazeCursorRef.current;
    console.log('🟢 커서 위치 업데이트:', { 
      x: element.style.left, 
      y: element.style.top,
      display: element.style.display,
      visibility: element.style.visibility,
      opacity: element.style.opacity,
      zIndex: element.style.zIndex,
      transform: element.style.transform,
      boundingRect: element.getBoundingClientRect(),
      computedStyle: {
        display: window.getComputedStyle(element).display,
        visibility: window.getComputedStyle(element).visibility,
        opacity: window.getComputedStyle(element).opacity,
        zIndex: window.getComputedStyle(element).zIndex
      }
    });
  };

  // 비디오 프레임 처리
  const processVideoFrame = useCallback(async () => {
    if (!isTracking || !faceMeshRef.current || !videoRef.current) {
      return;
    }
    
    try {
      if (videoRef.current.readyState >= 2) {
        await faceMeshRef.current.send({ image: videoRef.current });
      }
    } catch (error) {
      console.error('💥 프레임 처리 오류:', error);
    }
    
    if (isTracking) {
      animationFrameRef.current = requestAnimationFrame(processVideoFrame);
    }
  }, [isTracking]);

  // 카메라 시작
  const startCamera = async () => {
    try {
      console.log('🎬 Iris 추적 카메라 시작...');
      setStatus('📹 카메라 연결 중...');
      
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { 
          width: 640, 
          height: 480,
          facingMode: 'user'
        }
      });
      
      console.log('✅ 비디오 스트림 획득');
      
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        streamRef.current = stream;
        
        videoRef.current.onloadedmetadata = () => {
          console.log('🎯 비디오 메타데이터 로드 완료');
          setIsTracking(true);
          setStatus('👁️ Iris 추적 중...');
        };
      }
      
    } catch (error) {
      console.error('💥 카메라 시작 실패:', error);
      setStatus(`❌ 카메라 오류: ${error.message}`);
    }
  };

  // 카메라 정지
  const stopCamera = () => {
    console.log('🛑 Iris 추적 카메라 정지');
    setIsTracking(false);
    
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    
    if (gazeCursorRef.current) {
      gazeCursorRef.current.style.display = 'none';
    }
    
    setStatus('⏹️ 카메라 정지됨');
    setDebugInfo('');
    setEyeData('');
  };

  // 간단한 캘리브레이션
  const quickCalibrate = () => {
    if (!isTracking) {
      alert('먼저 시선 추적을 시작해주세요.');
      return;
    }
    
    const centerX = window.innerWidth / 2;
    const centerY = window.innerHeight / 2;
    
    // 현재 커서 위치 가져오기
    const currentX = parseFloat(gazeCursorRef.current?.style.left || '0');
    const currentY = parseFloat(gazeCursorRef.current?.style.top || '0');
    console.log('🎯 현재 커서 위치:', { currentX, currentY });

    // 중심점으로부터의 오프셋 계산
    const offsetX = (centerX - currentX) / window.innerWidth * 0.5; // 0.5는 스케일 조정
    const offsetY = (centerY - currentY) / window.innerHeight * 0.5;
    
    setCalibrationOffsets({ x: offsetX, y: offsetY });
    setDebugInfo(`캘리브레이션 완료! 오프셋: (${offsetX.toFixed(3)}, ${offsetY.toFixed(3)})`);
    console.log('🎯 캘리브레이션 완료:', { offsetX, offsetY });
  };

  // 캘리브레이션 리셋
  const resetCalibration = () => {
    setCalibrationOffsets({ x: 0, y: 0 });
    setDebugInfo('캘리브레이션 리셋됨');
    console.log('🔄 캘리브레이션 리셋');
  };

  // 테스트 커서 (강화된 버전)
  const showTestCursor = () => {
    if (gazeCursorRef.current) {
      const element = gazeCursorRef.current;
      
      // 모든 스타일 강제 적용
      element.style.display = 'block';
      element.style.visibility = 'visible';
      element.style.opacity = '1';
      element.style.left = (window.innerWidth / 2) + 'px';
      element.style.top = (window.innerHeight / 2) + 'px';
      element.style.transform = 'translate(-50%, -50%)';
      element.style.zIndex = '99999'; // 더 높은 z-index
      element.style.position = 'fixed';
      element.style.pointerEvents = 'none';
      
      // 크기와 색상 강화
      element.style.width = '30px';
      element.style.height = '30px';
      element.style.backgroundColor = '#ff0000'; // 빨간색으로 변경해서 더 잘 보이게
      element.style.border = '5px solid white';
      element.style.borderRadius = '50%';
      element.style.boxShadow = '0 0 20px rgba(255, 0, 0, 1)';
      
      setDebugInfo('🔴 강화된 테스트 커서 표시됨 - 빨간 원이 화면 중앙에 보이시나요?');
      
      console.log('🎯 강화된 테스트 커서 상태:', {
        left: element.style.left,
        top: element.style.top,
        display: element.style.display,
        visibility: element.style.visibility,
        opacity: element.style.opacity,
        zIndex: element.style.zIndex,
        boundingRect: element.getBoundingClientRect()
      });
    } else {
      console.error('❌ gazeCursorRef가 없습니다');
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-indigo-600 via-purple-600 to-pink-600 text-white p-5">
      <div className="max-w-4xl mx-auto text-center">
        <h1 className="text-4xl font-bold mb-3 drop-shadow-lg">👁️ MediaPipe Iris 추적</h1>
        <p className="text-xl opacity-90 mb-8">정밀 홍채 추적으로 정확한 시선 감지</p>

        {/* 컨트롤 버튼들 */}
        <div className="flex flex-wrap justify-center gap-4 mb-6">
          <button
            onClick={() => {
              console.log('🖱️ Iris 추적 시작 버튼 클릭');
              startCamera();
            }}
            disabled={!isModelLoaded || isTracking}
            className="bg-white/20 border-2 border-white/30 hover:bg-white/30 disabled:opacity-50 disabled:cursor-not-allowed px-6 py-3 rounded-full font-semibold transition-all duration-300 hover:-translate-y-1"
          >
            📹 Iris 추적 시작 {!isModelLoaded && '(로딩 중...)'}
          </button>
          <button
            onClick={stopCamera}
            disabled={!isTracking}
            className="bg-white/20 border-2 border-white/30 hover:bg-white/30 disabled:opacity-50 disabled:cursor-not-allowed px-6 py-3 rounded-full font-semibold transition-all duration-300 hover:-translate-y-1"
          >
            ⏹️ 추적 정지
          </button>
          <button
            onClick={showTestCursor}
            className="bg-green-500/20 border-2 border-green-400/50 hover:bg-green-500/30 px-6 py-3 rounded-full font-semibold transition-all duration-300 hover:-translate-y-1"
          >
            🎯 테스트 커서
          </button>
          <button
            onClick={quickCalibrate}
            disabled={!isTracking}
            className="bg-yellow-500/20 border-2 border-yellow-400/50 hover:bg-yellow-500/30 disabled:opacity-50 disabled:cursor-not-allowed px-6 py-3 rounded-full font-semibold transition-all duration-300 hover:-translate-y-1"
          >
            ⚖️ 중심 맞추기
          </button>
          <button
            onClick={resetCalibration}
            className="bg-red-500/20 border-2 border-red-400/50 hover:bg-red-500/30 px-6 py-3 rounded-full font-semibold transition-all duration-300 hover:-translate-y-1"
          >
            🔄 리셋
          </button>
        </div>

        {/* Iris 민감도 조정 */}
        <div className="bg-white/10 backdrop-blur-md rounded-xl p-4 mb-6 max-w-lg mx-auto">
          <h3 className="text-yellow-400 font-semibold mb-3">⚙️ 시선 추적 민감도</h3>
          
          {/* X축 민감도 */}
          <div className="mb-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm text-blue-300">↔️ 좌우 (X축)</span>
              <span className="text-sm text-gray-300">{sensitivity.toFixed(1)}x</span>
            </div>
            <div className="flex items-center gap-4">
              <span className="text-xs">낮음</span>
              <input 
                type="range" 
                min="0.5" 
                max="5.0" 
                step="0.1" 
                value={sensitivity}
                onChange={(e) => {
                  setSensitivity(parseFloat(e.target.value));
                  console.log('🔧 X축 민감도 변경:', parseFloat(e.target.value));
                }}
                className="flex-1 h-2 bg-blue-300 rounded-lg appearance-none cursor-pointer"
              />
              <span className="text-xs">높음</span>
            </div>
          </div>

          {/* Y축 민감도 */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm text-green-300">↕️ 위아래 (Y축)</span>
              <span className="text-sm text-gray-300">{sensitivityY.toFixed(1)}x</span>
            </div>
            <div className="flex items-center gap-4">
              <span className="text-xs">낮음</span>
              <input 
                type="range" 
                min="0.5" 
                max="8.0" 
                step="0.1" 
                value={sensitivityY}
                onChange={(e) => {
                  setSensitivityY(parseFloat(e.target.value));
                  console.log('🔧 Y축 민감도 변경:', parseFloat(e.target.value));
                }}
                className="flex-1 h-2 bg-green-300 rounded-lg appearance-none cursor-pointer"
              />
              <span className="text-xs">높음</span>
            </div>
          </div>
        </div>

        {/* 상태 표시 */}
        <div className="bg-white/10 backdrop-blur-md rounded-xl p-4 mb-6">
          <div className="text-lg font-semibold mb-2">{status}</div>
          
          {/* 시스템 상태 */}
          <div className="text-sm text-gray-200 font-mono bg-black/20 p-2 rounded mb-2">
            🔧 Iris 시스템 상태:<br/>
            • MediaPipe Iris: {isModelLoaded ? '✅ Ready' : '❌ Loading'}<br/>
            • Iris 추적 중: {isTracking ? '✅ Active' : '❌ Inactive'}<br/>
            • Face Mesh: {faceMeshRef.current ? '✅ Connected' : '❌ Not Ready'}<br/>
            • 비디오: {videoRef.current ? '✅ Streaming' : '❌ Not Connected'}<br/>
            • 캘리브레이션: {calibrationOffsets.x !== 0 || calibrationOffsets.y !== 0 ? `✅ 적용됨 (${calibrationOffsets.x.toFixed(3)}, ${calibrationOffsets.y.toFixed(3)})` : '❌ 기본값'}
          </div>
          
          {eyeData && (
            <div className="text-sm text-blue-300 font-mono bg-black/20 p-2 rounded mb-2">
              👁️ Iris 데이터: {eyeData}
            </div>
          )}
          {debugInfo && (
            <div className="text-sm text-yellow-300 font-mono bg-black/20 p-2 rounded">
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
        </div>

        {/* Iris 추적 설명 */}
        <div className="bg-white/10 backdrop-blur-md rounded-xl p-6 text-left max-w-2xl mx-auto">
          <h3 className="text-yellow-400 text-xl font-semibold mb-4">🔬 MediaPipe Iris 특징</h3>
          <ul className="space-y-2 text-sm">
            <li>• <strong>정밀 홍채 추적:</strong> 468개 얼굴 랜드마크 + 10개 홍채 랜드마크</li>
            <li>• <strong>실제 눈동자 위치:</strong> 홍채 중심점 기반 정확한 시선 계산</li>
            <li>• <strong>실시간 추적:</strong> 빨간 점들이 홍채 포인트, 녹색 점이 중심</li>
            <li>• <strong>고정밀 매핑:</strong> 눈 경계 대비 홍채 상대 위치 계산</li>
            <li>• <strong>개선된 반응성:</strong> 미세한 눈동자 움직임도 감지</li>
          </ul>
          <div className="mt-4 p-3 bg-blue-500/20 rounded-lg">
            <p className="text-sm"><strong>💡 두 가지 추적:</strong></p>
            <p className="text-sm">• 빨간 점들: 비디오에서 홍채 포인트 추적</p>
            <p className="text-sm">• 초록 점: 화면 전체를 따라다니는 가상 시선 커서</p>
            <p className="text-sm">• 십자선을 바라보며 "중심 맞추기"로 캘리브레이션하세요!</p>
          </div>
        </div>
      </div>

      {/* 화면 중앙 십자선 (캘리브레이션용) */}
      <div className="fixed inset-0 pointer-events-none" style={{ zIndex: 9998 }}>
        <div 
          className="absolute bg-white/30"
          style={{
            left: '50%',
            top: '50%',
            width: '20px',
            height: '2px',
            transform: 'translate(-50%, -50%)',
          }}
        />
        <div 
          className="absolute bg-white/30"
          style={{
            left: '50%',
            top: '50%',
            width: '2px',
            height: '20px',
            transform: 'translate(-50%, -50%)',
          }}
        />
      </div>

      {/* 시선 추적 가상 커서 점 */}
      <div
        ref={gazeCursorRef}
        className="fixed pointer-events-none"
        style={{
          width: '20px',
          height: '20px',
          backgroundColor: '#00ff88',
          borderRadius: '50%',
          border: '3px solid rgba(255, 255, 255, 0.8)',
          boxShadow: `
            0 0 15px rgba(0, 255, 136, 0.8),
            0 0 30px rgba(0, 255, 136, 0.4),
            inset 0 0 5px rgba(255, 255, 255, 0.6)
          `,
          zIndex: 9999,
          display: 'none',
          transform: 'translate(-50%, -50%)',
          transition: 'all 0.1s ease-out',
        }}
      >
        <div 
          className="absolute inset-2 bg-white rounded-full opacity-60"
          style={{ animation: 'pulseAnimation 2s ease-in-out infinite' }}
        />
      </div>

      {/* CSS 애니메이션을 위한 스타일 태그 */}
      <style dangerouslySetInnerHTML={{
        __html: `
          @keyframes pulseAnimation {
            0%, 100% { opacity: 0.6; }
            50% { opacity: 0.2; }
          }
        `
      }} />
    </div>
  );
};

export default IrisTracker;