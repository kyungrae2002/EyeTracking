import React, { useState, useEffect, useRef, useCallback } from 'react';

const SimpleMediaPipeTracker = () => {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const gazeCursorRef = useRef(null);
  
  const [isModelLoaded, setIsModelLoaded] = useState(false);
  const [isTracking, setIsTracking] = useState(false);
  const [status, setStatus] = useState('⏳ MediaPipe 로딩 중...');
  const [debugInfo, setDebugInfo] = useState('');
  const [eyeData, setEyeData] = useState('');
  const [sensitivity, setSensitivity] = useState(2.0);
  
  const faceMeshRef = useRef(null);
  const streamRef = useRef(null);
  const animationFrameRef = useRef(null);
  
  // MediaPipe 스크립트 로딩 (간단한 버전)
  const loadMediaPipeScripts = () => {
    return new Promise((resolve, reject) => {
      if (typeof window.FaceMesh !== 'undefined') {
        console.log('✅ MediaPipe 이미 로드됨');
        resolve();
        return;
      }

      console.log('📦 MediaPipe 스크립트 로딩 시작...');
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
      console.log('🚀 추적 루프 시작!');
      processVideoFrame();
    } else if (!isTracking && animationFrameRef.current) {
      console.log('⏹️ 추적 루프 정지');
      cancelAnimationFrame(animationFrameRef.current);
    }
  }, [isTracking]);

  // MediaPipe 초기화
  useEffect(() => {
    const initMediaPipe = async () => {
      try {
        console.log('🎬 MediaPipe 초기화 시작...');
        await loadMediaPipeScripts();
        
        if (typeof window.FaceMesh !== 'undefined') {
          console.log('🔧 FaceMesh 인스턴스 생성...');
          
          const faceMesh = new window.FaceMesh({
            locateFile: (file) => {
              const url = `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${file}`;
              console.log(`📁 파일 요청: ${url}`);
              return url;
            }
          });

          // 간단한 설정
          faceMesh.setOptions({
            maxNumFaces: 1,
            refineLandmarks: false, // 단순화
            minDetectionConfidence: 0.3, // 낮춤
            minTrackingConfidence: 0.3   // 낮춤
          });

          faceMesh.onResults(onFaceMeshResults);
          faceMeshRef.current = faceMesh;
          
          setIsModelLoaded(true);
          setStatus('✅ MediaPipe 준비 완료! 카메라를 시작하세요.');
          console.log('🎉 MediaPipe 초기화 완료!');
        } else {
          throw new Error('FaceMesh를 찾을 수 없습니다');
        }
      } catch (error) {
        console.error('💥 MediaPipe 초기화 실패:', error);
        setStatus(`❌ MediaPipe 초기화 실패: ${error.message}`);
      }
    };

    initMediaPipe();

    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, []);

  // MediaPipe 결과 처리 (단순화된 버전)
  const onFaceMeshResults = useCallback((results) => {
    console.log('📊 FaceMesh 결과 받음');
    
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
      
      // 간단한 눈 영역 그리기
      drawSimpleEyes(ctx, landmarks, canvas);
      
      // 간단한 시선 추적
      calculateSimpleGaze(landmarks);
      
      setDebugInfo(`얼굴 감지됨, 랜드마크: ${landmarks.length}개`);
      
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
  }, [isTracking]);

  // 간단한 눈 그리기
  const drawSimpleEyes = (ctx, landmarks, canvas) => {
    // 왼쪽 눈 포인트들
    const leftEye = [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246];
    // 오른쪽 눈 포인트들
    const rightEye = [362, 382, 381, 380, 374, 373, 390, 249, 263, 466, 388, 387, 386, 385, 384, 398];

    ctx.strokeStyle = '#00ff00';
    ctx.fillStyle = 'rgba(0, 255, 0, 0.1)';
    ctx.lineWidth = 1;

    // 왼쪽 눈 그리기
    ctx.beginPath();
    leftEye.forEach((index, i) => {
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
    ctx.fill();

    // 오른쪽 눈 그리기
    ctx.beginPath();
    rightEye.forEach((index, i) => {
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
    ctx.fill();

    // 핵심 포인트 표시
    ctx.fillStyle = '#ff0000';
    [33, 133, 362, 263, 1].forEach(index => {
      if (landmarks[index]) {
        const point = landmarks[index];
        ctx.beginPath();
        ctx.arc(point.x * canvas.width, point.y * canvas.height, 3, 0, 2 * Math.PI);
        ctx.fill();
      }
    });
  };

  // 개선된 시선 추적 계산
  const calculateSimpleGaze = (landmarks) => {
    try {
      // 더 정확한 눈동자 추정을 위한 포인트들
      const leftEyePoints = {
        outer: landmarks[33],    // 왼쪽 눈 바깥쪽
        inner: landmarks[133],   // 왼쪽 눈 안쪽  
        top: landmarks[159],     // 왼쪽 눈 위쪽
        bottom: landmarks[145],  // 왼쪽 눈 아래쪽
        center: landmarks[468] || getEyeCenter(landmarks, [33, 7, 163, 144, 145, 153, 154, 155, 133])
      };

      const rightEyePoints = {
        outer: landmarks[263],   // 오른쪽 눈 바깥쪽
        inner: landmarks[362],   // 오른쪽 눈 안쪽
        top: landmarks[386],     // 오른쪽 눈 위쪽  
        bottom: landmarks[374],  // 오른쪽 눈 아래쪽
        center: landmarks[473] || getEyeCenter(landmarks, [362, 382, 381, 380, 374, 373, 390, 249])
      };

      if (!leftEyePoints.center || !rightEyePoints.center) {
        console.log('❌ 눈 중심점 계산 실패');
        return;
      }

      console.log('👁️ 왼쪽 눈 포인트들:', leftEyePoints);
      console.log('👁️ 오른쪽 눈 포인트들:', rightEyePoints);

      // 각 눈의 시선 방향 계산 (눈동자의 상대적 위치)
      const leftGazeRatio = calculateEyeGazeRatio(leftEyePoints);
      const rightGazeRatio = calculateEyeGazeRatio(rightEyePoints);

      console.log('📊 왼쪽 눈 시선 비율:', leftGazeRatio);
      console.log('📊 오른쪽 눈 시선 비율:', rightGazeRatio);

      // 양쪽 눈의 평균 시선 방향
      const avgGazeRatio = {
        x: (leftGazeRatio.x + rightGazeRatio.x) / 2,
        y: (leftGazeRatio.y + rightGazeRatio.y) / 2
      };

      console.log('🎯 평균 시선 비율:', avgGazeRatio);

      // 화면 좌표로 변환 (개선된 매핑)
      // X축: 0 = 화면 왼쪽, 0.5 = 중앙, 1 = 오른쪽
      // Y축: 0 = 화면 위쪽, 0.5 = 중앙, 1 = 아래쪽
      
      const screenX = window.innerWidth * ((avgGazeRatio.x - 0.5) * sensitivity + 0.5);
      const screenY = window.innerHeight * ((avgGazeRatio.y - 0.5) * sensitivity + 0.5);

      console.log('🖥️ 계산된 화면 좌표:', { screenX, screenY });

      // 경계 제한
      const boundedX = Math.max(30, Math.min(window.innerWidth - 30, screenX));
      const boundedY = Math.max(30, Math.min(window.innerHeight - 30, screenY));

      // 커서 업데이트
      updateGazeCursor({ x: boundedX, y: boundedY });

      // 디버그 정보
      setEyeData(`L:(${leftGazeRatio.x.toFixed(2)},${leftGazeRatio.y.toFixed(2)}) R:(${rightGazeRatio.x.toFixed(2)},${rightGazeRatio.y.toFixed(2)})`);
      setDebugInfo(`평균:(${avgGazeRatio.x.toFixed(3)},${avgGazeRatio.y.toFixed(3)}) → 화면:(${Math.round(boundedX)},${Math.round(boundedY)})`);
      
      console.log(`🔴 최종 커서 위치: (${Math.round(boundedX)}, ${Math.round(boundedY)})`);
      
    } catch (error) {
      console.error('💥 시선 계산 오류:', error);
      setDebugInfo(`시선 계산 오류: ${error.message}`);
    }
  };

  // 개별 눈의 시선 비율 계산
  const calculateEyeGazeRatio = (eyePoints) => {
    if (!eyePoints.center || !eyePoints.outer || !eyePoints.inner) {
      return { x: 0.5, y: 0.5 }; // 중앙값 반환
    }

    // 눈의 가로 길이
    const eyeWidth = Math.abs(eyePoints.outer.x - eyePoints.inner.x);
    // 눈의 세로 길이 (대략적)
    const eyeHeight = eyePoints.top && eyePoints.bottom ? 
      Math.abs(eyePoints.top.y - eyePoints.bottom.y) : eyeWidth * 0.3;

    // 눈의 중심점 (기하학적 중심)
    const eyeCenterX = (eyePoints.outer.x + eyePoints.inner.x) / 2;
    const eyeCenterY = eyePoints.top && eyePoints.bottom ? 
      (eyePoints.top.y + eyePoints.bottom.y) / 2 : eyePoints.center.y;

    // 눈동자 중심의 상대적 위치 (0~1 범위)
    const ratioX = 0.5 + (eyePoints.center.x - eyeCenterX) / (eyeWidth * 0.8); // 0.8로 스케일 조정
    const ratioY = 0.5 + (eyePoints.center.y - eyeCenterY) / (eyeHeight * 0.8);

    return {
      x: Math.max(0, Math.min(1, ratioX)),
      y: Math.max(0, Math.min(1, ratioY))
    };
  };

  // 눈 중심점 계산
  const getEyeCenter = (landmarks, indices) => {
    let sumX = 0, sumY = 0, count = 0;
    indices.forEach(index => {
      if (landmarks[index]) {
        sumX += landmarks[index].x;
        sumY += landmarks[index].y;
        count++;
      }
    });
    return count > 0 ? { x: sumX / count, y: sumY / count } : null;
  };

  // 커서 업데이트
  const updateGazeCursor = (position) => {
    if (gazeCursorRef.current) {
      gazeCursorRef.current.style.left = position.x + 'px';
      gazeCursorRef.current.style.top = position.y + 'px';
      gazeCursorRef.current.style.display = 'block';
      gazeCursorRef.current.style.visibility = 'visible';
      gazeCursorRef.current.style.opacity = '1';
    }
  };

  // 비디오 프레임 처리
  const processVideoFrame = useCallback(async () => {
    if (!isTracking || !faceMeshRef.current || !videoRef.current) {
      console.log('⏹️ 프레임 처리 조건 불충족');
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
      console.log('🎬 카메라 시작...');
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
          setStatus('👁️ 얼굴 추적 중...');
        };
      }
      
    } catch (error) {
      console.error('💥 카메라 시작 실패:', error);
      setStatus(`❌ 카메라 오류: ${error.message}`);
    }
  };

  // 카메라 정지
  const stopCamera = () => {
    console.log('🛑 카메라 정지');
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

  // 테스트 커서
  const showTestCursor = () => {
    if (gazeCursorRef.current) {
      gazeCursorRef.current.style.display = 'block';
      gazeCursorRef.current.style.left = '50%';
      gazeCursorRef.current.style.top = '50%';
      gazeCursorRef.current.style.transform = 'translate(-50%, -50%)';
      setDebugInfo('테스트 커서 표시됨');
      console.log('🎯 테스트 커서 표시');
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-purple-500 via-pink-500 to-red-500 text-white p-5">
      <div className="max-w-4xl mx-auto text-center">
        <h1 className="text-4xl font-bold mb-3 drop-shadow-lg">👁️ MediaPipe 시선 추적</h1>
        <p className="text-xl opacity-90 mb-8">간단하고 안정적인 얼굴 인식</p>

        {/* 컨트롤 버튼들 */}
        <div className="flex flex-wrap justify-center gap-4 mb-6">
          <button
            onClick={() => {
              console.log('🖱️ 카메라 시작 버튼 클릭');
              startCamera();
            }}
            disabled={!isModelLoaded || isTracking}
            className="bg-white/20 border-2 border-white/30 hover:bg-white/30 disabled:opacity-50 disabled:cursor-not-allowed px-6 py-3 rounded-full font-semibold transition-all duration-300 hover:-translate-y-1"
          >
            📹 카메라 시작 {!isModelLoaded && '(로딩 중...)'}
          </button>
          <button
            onClick={stopCamera}
            disabled={!isTracking}
            className="bg-white/20 border-2 border-white/30 hover:bg-white/30 disabled:opacity-50 disabled:cursor-not-allowed px-6 py-3 rounded-full font-semibold transition-all duration-300 hover:-translate-y-1"
          >
            ⏹️ 카메라 정지
          </button>
          <button
            onClick={showTestCursor}
            className="bg-green-500/20 border-2 border-green-400/50 hover:bg-green-500/30 px-6 py-3 rounded-full font-semibold transition-all duration-300 hover:-translate-y-1"
          >
            🎯 테스트 커서
          </button>
        </div>

        {/* 민감도 조정 */}
        <div className="bg-white/10 backdrop-blur-md rounded-xl p-4 mb-6 max-w-md mx-auto">
          <h3 className="text-yellow-400 font-semibold mb-3">⚙️ 시선 추적 민감도</h3>
          <div className="flex items-center gap-4">
            <span className="text-sm">낮음</span>
            <input 
              type="range" 
              min="0.5" 
              max="4.0" 
              step="0.1" 
              value={sensitivity}
              onChange={(e) => {
                setSensitivity(parseFloat(e.target.value));
                console.log('🔧 민감도 변경:', parseFloat(e.target.value));
              }}
              className="flex-1 h-2 bg-gray-300 rounded-lg appearance-none cursor-pointer"
            />
            <span className="text-sm">높음</span>
          </div>
          <div className="text-center mt-2 text-sm text-gray-300">
            현재: {sensitivity.toFixed(1)}x
          </div>
        </div>

        {/* 상태 표시 */}
        <div className="bg-white/10 backdrop-blur-md rounded-xl p-4 mb-6">
          <div className="text-lg font-semibold mb-2">{status}</div>
          
          {/* 시스템 상태 */}
          <div className="text-sm text-gray-200 font-mono bg-black/20 p-2 rounded mb-2">
            🔧 시스템 상태:<br/>
            • MediaPipe 로드: {isModelLoaded ? '✅ Yes' : '❌ No'}<br/>
            • 추적 중: {isTracking ? '✅ Yes' : '❌ No'}<br/>
            • Face Mesh: {faceMeshRef.current ? '✅ Ready' : '❌ Not Ready'}<br/>
            • 비디오: {videoRef.current ? '✅ Connected' : '❌ Not Connected'}
          </div>
          
          {eyeData && (
            <div className="text-sm text-blue-300 font-mono bg-black/20 p-2 rounded mb-2">
              👁️ 눈 데이터: {eyeData}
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

        {/* 사용법 */}
        <div className="bg-white/10 backdrop-blur-md rounded-xl p-6 text-left max-w-2xl mx-auto">
          <h3 className="text-yellow-400 text-xl font-semibold mb-4">📋 간단한 사용법</h3>
          <ol className="space-y-2">
            <li>1. MediaPipe가 로드될 때까지 기다리세요</li>
            <li>2. "카메라 시작" 버튼을 클릭하세요</li>
            <li>3. 카메라 권한을 허용하세요</li>
            <li>4. 얼굴이 감지되면 녹색 선이 나타납니다</li>
            <li>5. 빨간 점이 시선을 따라 움직입니다</li>
          </ol>
        </div>
      </div>

      {/* 시선 추적 빨간 점 */}
      <div
        ref={gazeCursorRef}
        className="fixed pointer-events-none"
        style={{
          width: '18px',
          height: '18px',
          background: 'radial-gradient(circle, #ef4444, #dc2626)',
          border: '2px solid rgba(255, 255, 255, 0.9)',
          borderRadius: '50%',
          boxShadow: `
            0 0 15px rgba(239, 68, 68, 0.8),
            0 0 25px rgba(239, 68, 68, 0.4)
          `,
          zIndex: 9999,
          display: 'none',
          transform: 'translate(-50%, -50%)',
        }}
      >
        <div className="absolute inset-0.5 bg-white rounded-full opacity-70"></div>
      </div>
    </div>
  );
};

export default SimpleMediaPipeTracker;