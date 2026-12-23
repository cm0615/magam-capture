import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

createRoot(document.getElementById('root')!).render(<App />);

// 공유 수신(Web Share Target)과 오프라인 실행은 서비스 워커가 맡는다.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(new URL('sw.js', document.baseURI)).catch(() => {
      /* 서비스 워커를 쓸 수 없어도 '사진 선택'으로 앱은 계속 쓸 수 있다 */
    });
  });
}
