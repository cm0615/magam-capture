// public/sw.js 와 같은 기준을 쓴다. 공유로 받은 이미지와 직접 고른 이미지를 똑같이 검사한다.
export const MAX_IMAGE_BYTES = 20 * 1024 * 1024;

export type ImageProblem = 'empty' | 'unsupported' | 'too-large' | 'failed' | 'expired';
export type ImageType = 'image/png' | 'image/jpeg' | 'image/webp';

export function sniffImageType(b: Uint8Array): ImageType | null {
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (
    b.length >= 12 &&
    b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
    b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

export async function checkImage(
  file: Blob,
): Promise<{ ok: true; type: ImageType } | { ok: false; problem: ImageProblem }> {
  if (file.size === 0) return { ok: false, problem: 'empty' };
  if (file.size > MAX_IMAGE_BYTES) return { ok: false, problem: 'too-large' };
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const type = sniffImageType(head);
  return type ? { ok: true, type } : { ok: false, problem: 'unsupported' };
}

export const PROBLEM_MESSAGE: Record<ImageProblem, string> = {
  empty: '이미지가 비어 있어서 받지 못했어요.',
  unsupported: '지원하지 않는 파일이에요. PNG, JPEG, WebP 이미지만 사용할 수 있어요.',
  'too-large': '이미지가 너무 커요. 20MB 이하 이미지를 사용해 주세요.',
  failed: '공유한 이미지를 받는 중 문제가 생겼어요.',
  expired: '공유한 이미지를 찾을 수 없어요. 이미 등록했거나 보관 시간(1시간)이 지났어요.',
};
