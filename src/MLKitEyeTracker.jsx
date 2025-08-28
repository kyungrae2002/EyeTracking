import React, { useState, useEffect, useRef, useCallback } from 'react';

const MLKitEyeTracker = () => {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const gazeCursorRef = useRef(null);
  
  const [isMLKitLoaded, setIsMLKitLoaded] = useState(false);
  const [isTracking, setIsTracking] = useState(false);
  const [status, setStatus] = useState('⏳ ML Kit 로딩 중...');
  const [debugInfo, setDebugInfo] = useState('');
  const [eyeData, setEyeData] = useState('');
  
  const faceDetectorRef = useRef(null);
  const streamRef = useRef(null);
  const animationFrameRef = useRef(null);
  
  // ML Kit 스크립트 로딩
  const loadMLKitScripts = () => {
    return new Promise((resolve, reject) => {
      if (typeof window.faceDetection !== 'undefined') {
        resolve();
        return;
      }

      // ML Kit Face Detection 스크립트 로드
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.3/vision_bundle.js';
      script.crossOrigin = 'anonymous';
      script.onload = () => {
        console.log('ML Kit vision bundle 로드 완료');
        resolve();
      };
      script.onerror = (e) => {
        console.error('ML Kit 스크립트 로드 실패:', e);
        reject(e);
      };
      document.head.appendChild(script);
    });
  };

  // TensorFlow.js와 face-landmarks-detection 로딩 (수정된 버전)
  const loadTensorFlowFaceDetection = () => {
    return new Promise((resolve, reject) => {
      if (typeof window.tf !== 'undefined' && typeof window.faceLandmarksDetection !== 'undefined') {
        resolve();
        return;
      }

      const scripts = [
        {
          src: 'https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.15.0/dist/tf.min.js',
          check: () => typeof window.tf !== 'undefined'
        },
        {
          src: 'https://cdn.jsdelivr.net/npm/@tensorflow-models/face-landmarks-detection@1.0.5/dist/face-landmarks-detection.min.js',
          check: () => typeof window.faceLandmarksDetection !== 'undefined'
        }
      ];

      let loadedCount = 0;
      
      const loadScript = (scriptInfo, callback) => {
        if (scriptInfo.check()) {
          callback();
          return;
        }

        const script = document.createElement('script');
        script.src = scriptInfo.src;
        script.crossOrigin = 'anonymous';
        script.onload = () => {
          console.log(`스크립트 로드 완료: ${scriptInfo.src}`);
          // 로드 후 약간의 지연시간을 두고 체크
          setTimeout(() => {
            if (scriptInfo.check()) {
              callback();
            } else {
              reject(new Error(`스크립트 로드 후 객체를 찾을 수 없음: ${scriptInfo.src}`));
            }
          }, 200);
        };
        script.onerror = (e) => {
          console.error(`스크립트 로드 실패: ${scriptInfo.src}`, e);
          reject(e);
        };
        document.head.appendChild(script);
      };

      // 순차적으로 스크립트 로드
      const loadNext = (index) => {
        if (index >= scripts.length) {
          console.log('모든 스크립트 로드 완료');
          setTimeout(resolve, 300); // 최종 초기화 대기
          return;
        }

        loadScript(scripts[index], () => {
          loadedCount++;
          console.log(`${loadedCount}/${scripts.length} 스크립트 로드됨`);
          loadNext(index + 1);
        });
      };

      loadNext(0);
    });
  };

  // isTracking 상태 변화 감지 및 추적 시작 (디버그용)
  useEffect(() => {
    console.log('🔄 isTracking 상태 변경됨:', isTracking);
    
    if (isTracking) {
      console.log('✅ 추적이 활성화됨, 조건 확인 중...');
      console.log('🔍 추적 시작 조건:', {
        isTracking,
        hasFaceDetector: !!faceDetectorRef.current,
        hasVideo: !!videoRef.current,
        videoReadyState: videoRef.current?.readyState
      });
      
      // 조건이 맞으면 즉시 추적 시작
      if (faceDetectorRef.current && videoRef.current && videoRef.current.readyState >= 2) {
        console.log('🚀 조건 만족! 즉시 추적 시작');
        processVideoFrame();
      } else {
        console.log('⏳ 조건 불충족, 2초 후 재시도...');
        setTimeout(() => {
          if (isTracking && faceDetectorRef.current && videoRef.current) {
            console.log('🔄 재시도로 추적 시작');
            processVideoFrame();
          } else {
            console.error('❌ 재시도 후에도 조건 불충족:', {
              isTracking,
              hasFaceDetector: !!faceDetectorRef.current,
              hasVideo: !!videoRef.current
            });
          }
        }, 2000);
      }
    } else {
      console.log('⏹️ 추적이 비활성화됨');
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
        console.log('🛑 애니메이션 프레임 취소됨');
      }
    }
  }, [isTracking]);

  // ML Kit 초기화
  useEffect(() => {
    const initMLKit = async () => {
      try {
        console.log('ML Kit 초기화 시작...');
        await loadTensorFlowFaceDetection();
        
        if (typeof window.faceLandmarksDetection !== 'undefined' && typeof window.tf !== 'undefined') {
          console.log('TensorFlow.js 및 Face Landmarks Detection 확인됨');
          
          // TensorFlow 백엔드 설정 (더 안전한 방식)
          try {
            console.log('TensorFlow 백엔드 설정 시작...');
            await window.tf.setBackend('webgl');
            await window.tf.ready();
            console.log('TensorFlow WebGL 백엔드 준비 완료');
          } catch (backendError) {
            console.warn('WebGL 백엔드 실패, CPU 백엔드로 전환:', backendError);
            await window.tf.setBackend('cpu');
            await window.tf.ready();
            console.log('TensorFlow CPU 백엔드 준비 완료');
          }

          // Face Landmarks Detection 모델 로드
          console.log('Face Landmarks Detection 모델 로딩 시작...');
          const model = window.faceLandmarksDetection.SupportedModels.MediaPipeFaceMesh;
          const detectorConfig = {
            runtime: 'tfjs',
            refineLandmarks: true,
            maxFaces: 1
          };
          
          console.log('모델 설정:', detectorConfig);
          const detector = await window.faceLandmarksDetection.createDetector(model, detectorConfig);
          faceDetectorRef.current = detector;
          
          setIsMLKitLoaded(true);
          setStatus('✅ TensorFlow.js Face Detection 준비 완료! 카메라를 시작하세요.');
          console.log('Face Landmarks Detection 모델 로드 완료');
        } else {
          const missingLibs = [];
          if (typeof window.tf === 'undefined') missingLibs.push('TensorFlow.js');
          if (typeof window.faceLandmarksDetection === 'undefined') missingLibs.push('Face Landmarks Detection');
          throw new Error(`라이브러리 로드 실패: ${missingLibs.join(', ')}`);
        }
      } catch (error) {
        console.error('ML Kit 초기화 실패:', error);
        setStatus('⚠️ ML Kit 로딩 실패: ' + error.message);
      }
    };

    initMLKit();

    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, []);

  // 정밀한 눈동자(pupil) 추적 계산 (디버그 로그 추가)
  const calculatePreciseEyeGaze = (landmarks) => {
    console.log('👁️ calculatePreciseEyeGaze 시작, landmarks 수:', landmarks.length);
    
    try {
      // TensorFlow Face Landmarks Detection의 핵심 눈 포인트들
      const leftEyePoints = {
        // 눈 외곽 (더 정확한 경계)
        outerCorner: landmarks[33],   // 왼쪽 눈 바깥쪽 모서리
        innerCorner: landmarks[133],  // 왼쪽 눈 안쪽 모서리
        topCenter: landmarks[159],    // 위쪽 중앙
        bottomCenter: landmarks[145], // 아래쪽 중앙
        // 눈동자 추정 포인트들
        pupilCenter: landmarks[468] || calculateEyeCenter(landmarks, [33, 7, 163, 144, 145, 153, 154, 155, 133])
      };

      const rightEyePoints = {
        outerCorner: landmarks[263],   // 오른쪽 눈 바깥쪽 모서리  
        innerCorner: landmarks[362],   // 오른쪽 눈 안쪽 모서리
        topCenter: landmarks[386],     // 위쪽 중앙
        bottomCenter: landmarks[374],  // 아래쪽 중앙
        pupilCenter: landmarks[473] || calculateEyeCenter(landmarks, [362, 382, 381, 380, 374, 373, 390, 249])
      };

      console.log('🔍 왼쪽 눈 포인트들:');
      console.log('  - outerCorner (33):', leftEyePoints.outerCorner);
      console.log('  - innerCorner (133):', leftEyePoints.innerCorner);
      console.log('  - pupilCenter:', leftEyePoints.pupilCenter);

      console.log('🔍 오른쪽 눈 포인트들:');
      console.log('  - outerCorner (263):', rightEyePoints.outerCorner);
      console.log('  - innerCorner (362):', rightEyePoints.innerCorner);
      console.log('  - pupilCenter:', rightEyePoints.pupilCenter);

      if (!leftEyePoints.pupilCenter || !rightEyePoints.pupilCenter) {
        console.error('❌ 눈동자 중심점 감지 실패');
        console.log('leftPupilCenter:', leftEyePoints.pupilCenter);
        console.log('rightPupilCenter:', rightEyePoints.pupilCenter);
        return;
      }

      console.log('✅ 눈동자 중심점 감지 성공');

      // 더 정밀한 눈동자 위치 비율 계산
      console.log('📊 pupil ratio 계산 시작...');
      const leftPupilRatio = calculatePupilRatio(leftEyePoints);
      const rightPupilRatio = calculatePupilRatio(rightEyePoints);

      console.log('📈 Left pupil ratio:', leftPupilRatio);
      console.log('📈 Right pupil ratio:', rightPupilRatio);

      // 양쪽 눈의 평균 (더 안정적)
      const avgPupilRatio = {
        x: (leftPupilRatio.x + rightPupilRatio.x) / 2,
        y: (leftPupilRatio.y + rightPupilRatio.y) / 2
      };

      console.log('📊 Average pupil ratio:', avgPupilRatio);

      // 더 민감하고 정확한 화면 매핑
      const sensitivityX = 2.5; // 좌우 민감도 증가
      const sensitivityY = 2.0; // 상하 민감도 증가
      
      // 중심점 기준으로 변환 (0.5가 중심)
      const screenX = window.innerWidth * (0.5 + (0.5 - avgPupilRatio.x) * sensitivityX);
      const screenY = window.innerHeight * (0.5 + (avgPupilRatio.y - 0.5) * sensitivityY);

      console.log('🖥️ 계산된 화면 좌표:', { screenX, screenY });
      console.log('🖥️ 화면 크기:', { width: window.innerWidth, height: window.innerHeight });

      // 경계 제한 (더 넓은 범위)
      const boundedX = Math.max(10, Math.min(window.innerWidth - 10, screenX));
      const boundedY = Math.max(10, Math.min(window.innerHeight - 10, screenY));

      console.log('✂️ 경계 제한 후 좌표:', { boundedX, boundedY });

      // 시선 커서 업데이트
      console.log('🎯 시선 커서 업데이트...');
      updateGazeCursor({ x: boundedX, y: boundedY });
      
      // 상세 디버그 정보
      setEyeData(`L: (${leftPupilRatio.x.toFixed(3)}, ${leftPupilRatio.y.toFixed(3)}) R: (${rightPupilRatio.x.toFixed(3)}, ${rightPupilRatio.y.toFixed(3)})`);
      setDebugInfo(`Pupil: (${avgPupilRatio.x.toFixed(3)}, ${avgPupilRatio.y.toFixed(3)}) → Screen: (${Math.round(boundedX)}, ${Math.round(boundedY)})`);
      
      console.log('✅ calculatePreciseEyeGaze 완료');
      
    } catch (error) {
      console.error('💥 눈동자 추적 오류:', error);
      console.error('오류 스택:', error.stack);
      setDebugInfo(`오류: ${error.message}`);
    }
  };

  // 눈동자 위치 비율 계산 (개선된 버전)
  const calculatePupilRatio = (eyePoints) => {
    if (!eyePoints.pupilCenter || !eyePoints.outerCorner || !eyePoints.innerCorner) {
      return { x: 0.5, y: 0.5 };
    }

    // 눈 가로 길이 (바깥쪽 - 안쪽 모서리)
    const eyeWidth = Math.abs(eyePoints.outerCorner.x - eyePoints.innerCorner.x);
    // 눈 세로 길이 (위 - 아래)
    const eyeHeight = eyePoints.topCenter && eyePoints.bottomCenter ? 
      Math.abs(eyePoints.topCenter.y - eyePoints.bottomCenter.y) : eyeWidth * 0.3;

    // 눈동자의 상대적 위치 계산
    const pupilX = eyePoints.pupilCenter.x;
    const pupilY = eyePoints.pupilCenter.y;
    
    // 눈의 중심점
    const eyeCenterX = (eyePoints.outerCorner.x + eyePoints.innerCorner.x) / 2;
    const eyeCenterY = eyePoints.topCenter && eyePoints.bottomCenter ? 
      (eyePoints.topCenter.y + eyePoints.bottomCenter.y) / 2 : eyePoints.pupilCenter.y;

    // 정규화된 비율 계산 (0~1)
    const ratioX = 0.5 + (pupilX - eyeCenterX) / eyeWidth;
    const ratioY = 0.5 + (pupilY - eyeCenterY) / eyeHeight;

    return {
      x: Math.max(0, Math.min(1, ratioX)),
      y: Math.max(0, Math.min(1, ratioY))
    };
  };

  // 눈 중심점 계산 (백업용)
  const calculateEyeCenter = (landmarks, indices) => {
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


  // 시선 커서 업데이트 (디버그 로그 추가)
  const updateGazeCursor = (position) => {
    console.log('🎯 updateGazeCursor 호출됨, position:', position);
    
    if (gazeCursorRef.current) {
      console.log('✅ gazeCursorRef 존재함');
      gazeCursorRef.current.style.left = position.x + 'px';
      gazeCursorRef.current.style.top = position.y + 'px';
      gazeCursorRef.current.style.display = 'block';
      gazeCursorRef.current.style.visibility = 'visible';
      gazeCursorRef.current.style.opacity = '1';
      console.log('🔴 빨간 점 위치 설정 완료:', {
        left: gazeCursorRef.current.style.left,
        top: gazeCursorRef.current.style.top,
        display: gazeCursorRef.current.style.display
      });
    } else {
      console.error('❌ gazeCursorRef.current가 null입니다!');
    }
  };

  // ML Kit 결과 처리 (디버그 로그 추가)
  const processMLKitResults = useCallback(async (video) => {
    console.log('🎥 processMLKitResults 호출됨');
    
    if (!faceDetectorRef.current) {
      console.error('❌ faceDetectorRef.current가 null입니다');
      return;
    }
    
    if (!canvasRef.current) {
      console.error('❌ canvasRef.current가 null입니다');
      return;
    }

    try {
      console.log('🔍 얼굴 감지 시작...');
      const predictions = await faceDetectorRef.current.estimateFaces(video);
      console.log('📊 predictions 결과:', predictions);
      
      const canvas = canvasRef.current;
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      if (predictions && predictions.length > 0) {
        const face = predictions[0];
        console.log('✅ 얼굴 감지 성공!');
        console.log('📍 face 객체 구조:', Object.keys(face));
        console.log('🎯 키포인트 수:', face.keypoints ? face.keypoints.length : 'keypoints 없음');
        
        if (face.keypoints && face.keypoints.length > 0) {
          console.log('🎨 얼굴 랜드마크 그리기 시작...');
          drawFaceLandmarks(ctx, face.keypoints);
          
          console.log('👁️ 시선 추적 계산 시작...');
          calculatePreciseEyeGaze(face.keypoints);
        } else {
          console.warn('⚠️ 키포인트가 없거나 빈 배열입니다');
        }
        
      } else {
        console.log('❌ 얼굴이 감지되지 않음 (predictions 빈 배열 또는 null)');
        setDebugInfo('얼굴이 감지되지 않음');
        setEyeData('감지 대기 중...');
        
        if (gazeCursorRef.current) {
          gazeCursorRef.current.style.display = 'none';
        }
      }
      
    } catch (error) {
      console.error('💥 ML Kit 처리 오류:', error);
      console.error('오류 스택:', error.stack);
      setDebugInfo(`처리 오류: ${error.message}`);
    }
  }, []);

  // 얼굴 랜드마크 그리기
  const drawFaceLandmarks = (ctx, keypoints) => {
    // 눈 영역 하이라이트
    ctx.strokeStyle = '#00ff00';
    ctx.fillStyle = 'rgba(0, 255, 0, 0.1)';
    ctx.lineWidth = 1;

    // 핵심 포인트 그리기
    keypoints.forEach((point, index) => {
      // 눈 관련 포인트만 표시
      const eyeIndices = [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246,
                         362, 382, 381, 380, 374, 373, 390, 249, 263, 466, 388, 387, 386, 385, 384, 398,
                         468, 469, 470, 471, 472, 473, 474, 475, 476, 477]; // iris points
      
      if (eyeIndices.includes(index)) {
        ctx.fillStyle = index >= 468 ? '#ff0000' : '#00ff00'; // 홍채는 빨간색
        ctx.beginPath();
        ctx.arc(point.x * ctx.canvas.width, point.y * ctx.canvas.height, 
               index >= 468 ? 3 : 2, 0, 2 * Math.PI);
        ctx.fill();
      }
    });
  };

  // 비디오 프레임 처리 (디버그 로그 추가)
  const processVideoFrame = useCallback(async () => {
    console.log('🔄 processVideoFrame 호출됨');
    console.log('📊 상태 체크:', {
      isTracking,
      hasFaceDetector: !!faceDetectorRef.current,
      hasVideo: !!videoRef.current,
      videoReadyState: videoRef.current?.readyState
    });
    
    if (!isTracking) {
      console.log('⏹️ 추적이 중지된 상태입니다');
      return;
    }
    
    if (!faceDetectorRef.current) {
      console.log('❌ faceDetectorRef.current가 없습니다');
      return;
    }
    
    if (!videoRef.current) {
      console.log('❌ videoRef.current가 없습니다');
      return;
    }
    
    try {
      if (videoRef.current.readyState >= 2) {
        console.log('📹 비디오 준비됨, ML Kit 처리 시작...');
        await processMLKitResults(videoRef.current);
      } else {
        console.log('⏳ 비디오 아직 준비되지 않음 (readyState:', videoRef.current.readyState, ')');
      }
    } catch (error) {
      console.error('💥 프레임 처리 오류:', error);
      console.error('오류 스택:', error.stack);
    }
    
    if (isTracking) {
      console.log('🔁 다음 프레임 요청...');
      animationFrameRef.current = requestAnimationFrame(processVideoFrame);
    } else {
      console.log('⏹️ 추적 중지됨, 다음 프레임 요청 안함');
    }
  }, [isTracking, processMLKitResults]);

  // 카메라 시작 (디버그 로그 추가)
  const startCamera = async () => {
    try {
      console.log('🎬 startCamera 함수 시작');
      console.log('📊 현재 상태:', {
        isMLKitLoaded,
        isTracking,
        hasFaceDetector: !!faceDetectorRef.current,
        hasVideoRef: !!videoRef.current
      });
      
      setStatus('📹 카메라 연결 중...');
      console.log('📹 getUserMedia 요청 시작...');
      
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { 
          width: 640, 
          height: 480,
          facingMode: 'user'
        }
      });
      
      console.log('✅ 비디오 스트림 획득 성공:', stream);
      
      if (videoRef.current) {
        console.log('📺 videoRef 존재함, 스트림 설정 시작...');
        videoRef.current.srcObject = stream;
        streamRef.current = stream;
        console.log('✅ 비디오 스트림 설정 완료');
        
        videoRef.current.onloadedmetadata = () => {
          console.log('🎯 비디오 메타데이터 로드 완료!');
          console.log('📊 비디오 정보:', {
            videoWidth: videoRef.current.videoWidth,
            videoHeight: videoRef.current.videoHeight,
            readyState: videoRef.current.readyState
          });
          
          console.log('🟢 isTracking을 true로 설정...');
          setIsTracking(true);
          setStatus('👁️ ML Kit으로 정밀 시선 추적 중...');
          
          console.log('✅ 상태 설정 완료, useEffect에서 자동으로 추적 시작됨');
        };
        
        videoRef.current.onerror = (error) => {
          console.error('💥 비디오 오류:', error);
        };
        
      } else {
        console.error('❌ videoRef.current가 null입니다!');
      }
      
    } catch (error) {
      console.error('💥 카메라 시작 실패:', error);
      console.error('오류 스택:', error.stack);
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
    setEyeData('');
  };

  // 테스트 커서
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
    <div className="min-h-screen bg-gradient-to-br from-green-500 via-blue-500 to-purple-500 text-white p-5">
      <div className="max-w-4xl mx-auto text-center">
        <h1 className="text-4xl font-bold mb-3 drop-shadow-lg">👁️ ML Kit 정밀 시선 추적</h1>
        <p className="text-xl opacity-90 mb-8">TensorFlow.js + Face Landmarks Detection으로 홍채 추적</p>

        {/* 컨트롤 버튼들 */}
        <div className="flex flex-wrap justify-center gap-4 mb-6">
          <button
            onClick={() => {
              console.log('🖱️ 카메라 시작 버튼 클릭됨!');
              console.log('📊 버튼 클릭 시 상태:', {
                isMLKitLoaded,
                isTracking,
                buttonDisabled: !isMLKitLoaded || isTracking
              });
              startCamera();
            }}
            disabled={!isMLKitLoaded || isTracking}
            className="bg-white/20 border-2 border-white/30 hover:bg-white/30 disabled:opacity-50 disabled:cursor-not-allowed px-6 py-3 rounded-full font-semibold transition-all duration-300 hover:-translate-y-1"
          >
            📹 카메라 시작 {!isMLKitLoaded && '(로딩 중...)'}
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

        {/* 상태 및 정보 표시 */}
        <div className="bg-white/10 backdrop-blur-md rounded-xl p-4 mb-6">
          <div className="text-lg font-semibold mb-2">{status}</div>
          
          {/* 상세 시스템 상태 */}
          <div className="text-sm text-gray-200 font-mono bg-black/20 p-2 rounded mb-2">
            🔧 시스템 상태:<br/>
            • ML Kit 로드됨: {isMLKitLoaded ? '✅ Yes' : '❌ No'}<br/>
            • 추적 중: {isTracking ? '✅ Yes' : '❌ No'}<br/>
            • Face Detector: {faceDetectorRef.current ? '✅ Ready' : '❌ Not Ready'}<br/>
            • Video 준비: {videoRef.current ? '✅ Connected' : '❌ Not Connected'}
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
            className="w-[640px] h-[480px] bg-gray-800"
          />
          <canvas
            ref={canvasRef}
            width={640}
            height={480}
            className="absolute top-0 left-0 pointer-events-none"
          />
        </div>

        {/* ML Kit 특징 설명 */}
        <div className="bg-white/10 backdrop-blur-md rounded-xl p-6 text-left max-w-2xl mx-auto">
          <h3 className="text-yellow-400 text-xl font-semibold mb-4">🔬 ML Kit 정밀 추적 특징</h3>
          <ul className="space-y-2 text-sm">
            <li>• <strong>홍채 중심점 추적:</strong> 더 정확한 시선 방향 감지</li>
            <li>• <strong>TensorFlow.js 기반:</strong> 높은 정확도의 Face Landmarks Detection</li>
            <li>• <strong>468개 얼굴 랜드마크:</strong> 세밀한 눈 영역 분석</li>
            <li>• <strong>실시간 처리:</strong> WebGL 가속으로 빠른 추론</li>
            <li>• <strong>개선된 매핑:</strong> 눈 경계 기반 상대적 위치 계산</li>
          </ul>
          <div className="mt-4 p-3 bg-blue-500/20 rounded-lg">
            <p className="text-sm"><strong>💡 팁:</strong> 좋은 조명과 카메라 정면 시선으로 최고의 정확도를 얻으세요!</p>
          </div>
        </div>
      </div>

      {/* 정밀 시선 추적 빨간 점 */}
      <div
        ref={gazeCursorRef}
        className="fixed pointer-events-none"
        style={{
          width: '16px',
          height: '16px',
          background: 'radial-gradient(circle, #ef4444, #dc2626)',
          border: '2px solid rgba(255, 255, 255, 0.9)',
          borderRadius: '50%',
          boxShadow: `
            0 0 15px rgba(239, 68, 68, 0.9),
            0 0 25px rgba(239, 68, 68, 0.5),
            inset 0 0 5px rgba(255, 255, 255, 0.4)
          `,
          zIndex: 9999,
          display: 'none',
          transform: 'translate(-50%, -50%)',
        }}
      >
        <div className="absolute inset-0.5 bg-white rounded-full opacity-80"></div>
      </div>
    </div>
  );
};

export default MLKitEyeTracker;