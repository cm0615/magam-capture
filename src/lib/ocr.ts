import { createWorker, OEM } from 'tesseract.js';

export interface OcrProgress {
  /** 0~1 */
  progress: number;
  label: string;
}

const OCR_TIMEOUT_MS = 3 * 60 * 1000;

/**
 * 이미지에서 한국어·영어 글자를 읽는다.
 * OCR 엔진과 언어 데이터는 앱과 같은 출처(./tesseract/)에서 받고, 인식은 이 기기의 Web Worker 안에서만 실행된다.
 * 이미지와 인식 결과는 어디로도 전송하지 않는다.
 */
export async function recognizeImage(image: Blob, onProgress: (p: OcrProgress) => void,
  signal?: AbortSignal,
): Promise<string> {
  const base = new URL('tesseract/', document.baseURI).href;
  let worker: Awaited<ReturnType<typeof createWorker>> | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const work = (async () => {
    worker = await createWorker(['kor', 'eng'], OEM.LSTM_ONLY, {
      workerPath: `${base}worker.min.js`,
      corePath: base,
      langPath: base,
      workerBlobURL: false,
      gzip: true,
      logger: (m: { status: string; progress: number }) => {
        if (m.status === 'recognizing text') {
          onProgress({ progress: 0.3 + 0.7 * m.progress, label: '글자를 읽는 중' });
        } else if (m.status.startsWith('loading language') || m.status.startsWith('loaded language')) {
          onProgress({ progress: 0.1 + 0.15 * m.progress, label: '한국어·영어 데이터를 불러오는 중' });
        } else if (m.status.startsWith('initializ')) {
          onProgress({ progress: 0.25 + 0.05 * m.progress, label: 'OCR을 준비하는 중' });
        } else {
          onProgress({ progress: 0.1 * m.progress, label: 'OCR 엔진을 불러오는 중' });
        }
      },
      errorHandler: () => {
        /* 실패는 아래 await 에서 예외로 처리한다 */
      },
    });
    const { data } = await worker.recognize(image);
    return data.text ?? '';
  })();

  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('OCR 시간이 초과되었습니다.')), OCR_TIMEOUT_MS);
  });

  const stop = () => void worker?.terminate().catch(() => {});
  signal?.addEventListener('abort', stop, { once: true });

  try {
    onProgress({ progress: 0, label: 'OCR 엔진을 불러오는 중' });
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
    // 성공·실패·시간 초과와 관계없이 워커를 종료해 메모리를 돌려준다.
    stop();
    work.then(stop, stop);
  }
}
