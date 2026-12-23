import { useRef, type ReactNode } from 'react';

interface Props {
  onPick: (file: File) => void;
  className?: string;
  children: ReactNode;
}

/** '사진 선택' 버튼. 갤러리·파일에서 이미지 한 장을 고른다. */
export default function PhotoButton({ onPick, className = 'btn btn-primary', children }: Props) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className={className} onClick={() => input.current?.click()}>
        {children}
      </button>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        hidden
        data-testid="photo-input"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) onPick(file);
        }}
      />
    </>
  );
}
