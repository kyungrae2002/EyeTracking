import React, { useState, useEffect, useRef, useCallback } from 'react';

const SimpleEyeTracker = () => {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const gazeCursorRef = useRef(null);
  
  const [isModelLoaded, setIsModelLoaded] = useState(false);
  const [isTracking, setIsTracking] = useState(false);
  const [status, setStatus] = useState('⏳ MediaPipe 로딩 중...');
  const [debugInfo, setDebugInfo] = useState('');
  
  const faceMeshRef = useRef(null);
  const streamRef = useRef(null);
  const animationFrameRef = useRef(null);
  
  // MediaPipe 스크립트 로딩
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
          console.log(`스크립트 로드됨: ${src}`);
          if (loadedCount === scripts.length) {
            setTimeout(resolve, 100);
          }
        };
        script.onerror = (e) => {
          console.error(`스크립트 로드 실패: ${src}`, e);
          reject(e);
        };
        document.head.appendChild(script);
      });
    });
  };

  // MediaPipe 초기화
  useEffect(() => {
    const initMediaPipe = async () => {
      try {
        console.log('MediaPipe 초기화 시작...');
        await loadMediaPipeScripts();
        
        if (typeof window.FaceMesh !== 'undefined') {
          const faceMesh = new window.FaceMesh({
            locateFile: (file) => {
              return `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${file}`;
            }
          });

          faceMesh.setOptions({
            maxNumFaces: 1,
            refineLandmarks: false,
            minDetectionConfidence: 0.5,
            minTrackingConfidence: 0.5
          });

          faceMesh.onResults(onFaceMeshResults);
          faceMeshRef.current = faceMesh;
          
          setIsModelLoaded(true);
          setStatus('✅ MediaPipe 준비 완료! 카메라를 시작하세요.');
          console.log('MediaPipe 초기화 완료');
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

  // 간단한 시선 추적 계산
  const calculateSimpleGaze = (landmarks) => {
    try {
      // 간단한 눈 중심점 계산
      const leftEyeIndices = [33, 133, 160, 158, 157, 173];
      const rightEyeIndices = [362, 263, 387, 385, 386, 398];
      
      // 왼쪽 눈 중심
      let leftSum = { x: 0, y: 0 };
      let leftCount = 0;
      leftEyeIndices.forEach(idx => {
        if (landmarks[idx]) {
          leftSum.x += landmarks[idx].x;
          leftSum.y += landmarks[idx].y;
          leftCount++;
        }
      });
      
      // 오른쪽 눈 중심
      let rightSum = { x: 0, y: 0 };
      let rightCount = 0;
      rightEyeIndices.forEach(idx => {
        if (landmarks[idx]) {
          rightSum.x += landmarks[idx].x;
          rightSum.y += landmarks[idx].y;
          rightCount++;
        }
      });

      if (leftCount === 0 || rightCount === 0) return;

      const leftCenter = { x: leftSum.x / leftCount, y: leftSum.y / leftCount };
      const rightCenter = { x: rightSum.x / rightCount, y: rightSum.y / rightCount };
      
      // 두 눈의 중심점
      const eyesCenter = {
        x: (leftCenter.x + rightCenter.x) / 2,
        y: (leftCenter.y + rightCenter.y) / 2
      };

      // 코끝 위치
      const noseTip = landmarks[1];
      if (!noseTip) return;

      // 얼굴 중심에서의 상대적 위치 계산
      const deltaX = eyesCenter.x - 0.5; // 화면 중심을 0.5로 정규화
      const deltaY = eyesCenter.y - 0.5;

      // 화면 좌표로 변환 (더 간단한 매핑)
      const screenX = window.innerWidth * (0.5 - deltaX * 2); // 반전 및 스케일링
      const screenY = window.innerHeight * (0.5 + deltaY * 1.5);

      // 화면 경계 내로 제한
      const boundedX = Math.max(20, Math.min(window.innerWidth - 20, screenX));
      const boundedY = Math.max(20, Math.min(window.innerHeight - 20, screenY));

      // 빨간 점 위치 업데이트
      updateGazeCursor({ x: boundedX, y: boundedY });
      
      // 디버그 정보 업데이트
      setDebugInfo(`Eyes: (${eyesCenter.x.toFixed(3)}, ${eyesCenter.y.toFixed(3)}) → Screen: (${Math.round(boundedX)}, ${Math.round(boundedY)})`);
      
    } catch (error) {
      console.error('시선 계산 오류:', error);
      setDebugInfo(`오류: ${error.message}`);
    }
  };

  // 시선 커서 업데이트
  const updateGazeCursor = (position) => {
    if (gazeCursorRef.current) {
      gazeCursorRef.current.style.left = position.x + 'px';
      gazeCursorRef.current.style.top = position.y + 'px';
      gazeCursorRef.current.style.display = 'block';
      gazeCursorRef.current.style.visibility = 'visible';
      gazeCursorRef.current.style.opacity = '1';
      console.log(`커서 위치 업데이트: (${Math.round(position.x)}, ${Math.round(position.y)})`);
    } else {
      console.error('gazeCursorRef가 null입니다');
    }
  };

  // MediaPipe 결과 처리
  const onFaceMeshResults = useCallback((results) => {
    if (!isTracking || !canvasRef.current) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    
    // 캔버스 클리어
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (results.multiFaceLandmarks && results.multiFaceLandmarks.length > 0) {
      const landmarks = results.multiFaceLandmarks[0];
      console.log('얼굴 랜드마크 감지됨:', landmarks.length);
      
      // 간단한 얼굴 포인트 그리기
      ctx.fillStyle = '#00ff00';
      ctx.strokeStyle = '#00ff00';
      ctx.lineWidth = 1;

      // 핵심 포인트만 표시
      const keyPoints = [1, 33, 133, 362, 263]; // 코끝, 눈 모서리들
      keyPoints.forEach(index => {
        if (landmarks[index]) {
          const point = landmarks[index];
          ctx.beginPath();
          ctx.arc(point.x * canvas.width, point.y * canvas.height, 3, 0, 2 * Math.PI);
          ctx.fill();
        }
      });

      // 시선 추적 계산
      calculateSimpleGaze(landmarks);
      
    } else {
      console.log('얼굴이 감지되지 않음');
      setDebugInfo('얼굴이 감지되지 않음');
      
      // 커서 숨기기
      if (gazeCursorRef.current) {
        gazeCursorRef.current.style.display = 'none';
      }
    }
  }, [isTracking]);

  // 비디오 프레임 처리
  const processVideoFrame = useCallback(async () => {
    if (!isTracking || !faceMeshRef.current || !videoRef.current) return;
    
    try {
      if (videoRef.current.readyState >= 2) {
        await faceMeshRef.current.send({image: videoRef.current});
      }
    } catch (error) {
      console.error('프레임 처리 오류:', error);
    }
    
    if (isTracking) {
      animationFrameRef.current = requestAnimationFrame(processVideoFrame);
    }
  }, [isTracking]);

  // 카메라 시작
  const startCamera = async () => {
    try {
      setStatus('📹 카메라 연결 중...');
      console.log('카메라 시작 요청...');
      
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
        console.log('비디오 스트림 설정 완료');
        
        videoRef.current.onloadedmetadata = () => {
          console.log('비디오 메타데이터 로드 완료');
          setIsTracking(true);
          setStatus('👁️ 시선 추적 중...');
          
          // 빨간 점 강제 표시 (테스트용)
          if (gazeCursorRef.current) {
            gazeCursorRef.current.style.display = 'block';
            gazeCursorRef.current.style.left = '50%';
            gazeCursorRef.current.style.top = '50%';
            gazeCursorRef.current.style.transform = 'translate(-50%, -50%)';
            console.log('테스트용 커서 표시됨');
          }
          
          setTimeout(() => {
            processVideoFrame();
          }, 1000);
        };
      }
      
    } catch (error) {
      console.error('카메라 시작 실패:', error);
      setStatus(`❌ 카메라 오류: ${error.message}`);
    }
  };

  // 카메라 정지
  const stopCamera = () => {
    setIsTracking(false);
    console.log('카메라 정지');
    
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
    
    if (gazeCursorRef.current) {
      gazeCursorRef.current.style.display = 'none';
    }
    
    setStatus('⏹️ 카메라 정지됨');
    setDebugInfo('');
  };

  // 테스트 커서 표시
  const showTestCursor = () => {
    if (gazeCursorRef.current) {
      gazeCursorRef.current.style.display = 'block';
      gazeCursorRef.current.style.left = '50%';
      gazeCursorRef.current.style.top = '50%';
      gazeCursorRef.current.style.transform = 'translate(-50%, -50%)';
      setDebugInfo('테스트 커서가 화면 중앙에 표시됨');
      console.log('테스트 커서 표시');
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-500 via-purple-500 to-pink-500 text-white p-5">
      <div className="max-w-4xl mx-auto text-center">
        <h1 className="text-4xl font-bold mb-3 drop-shadow-lg">👁️ 간단한 시선 추적</h1>
        <p className="text-xl opacity-90 mb-8">실시간 빨간점 추적</p>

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
            onClick={showTestCursor}
            className="bg-green-500/20 border-2 border-green-400/50 hover:bg-green-500/30 px-6 py-3 rounded-full font-semibold transition-all duration-300 hover:-translate-y-1"
          >
            🎯 테스트 커서
          </button>
        </div>

        {/* 상태 표시 */}
        <div className="bg-white/10 backdrop-blur-md rounded-xl p-4 mb-6 inline-block">
          <div className="text-lg font-semibold mb-2">{status}</div>
          {debugInfo && (
            <div className="text-sm text-yellow-300 font-mono bg-black/20 p-2 rounded">
              🐛 {debugInfo}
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
            className="w-[640px] h-[480px] bg-gray-800"
          />
          <canvas
            ref={canvasRef}
            width={640}
            height={480}
            className="absolute top-0 left-0 pointer-events-none"
          />
        </div>

        {/* 사용법 */}
        <div className="bg-white/10 backdrop-blur-md rounded-xl p-6 text-left max-w-2xl mx-auto">
          <h3 className="text-yellow-400 text-xl font-semibold mb-4">📋 사용법</h3>
          <ol className="space-y-2">
            <li>1. "카메라 시작" 버튼을 클릭하세요</li>
            <li>2. 카메라 권한을 허용하세요</li>
            <li>3. 얼굴이 인식되면 빨간 점이 나타납니다</li>
            <li>4. 시선을 움직여서 빨간 점이 따라오는지 확인하세요</li>
            <li>5. "테스트 커서" 버튼으로 빨간 점 표시를 확인할 수 있습니다</li>
          </ol>
        </div>
      </div>

      {/* 시선 추적 빨간 점 */}
      <div
        ref={gazeCursorRef}
        className="fixed pointer-events-none"
        style={{
          width: '20px',
          height: '20px',
          background: 'radial-gradient(circle, #ef4444, #dc2626)',
          border: '3px solid rgba(255, 255, 255, 0.9)',
          borderRadius: '50%',
          boxShadow: `
            0 0 20px rgba(239, 68, 68, 0.8),
            0 0 30px rgba(239, 68, 68, 0.4)
          `,
          zIndex: 9999,
          display: 'none',
          transform: 'translate(-50%, -50%)',
        }}
      >
        <div className="absolute inset-1 bg-white rounded-full opacity-70"></div>
      </div>
    </div>
  );
};

export default SimpleEyeTracker;