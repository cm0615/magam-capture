/** 저장하는 데이터는 사용자가 확정한 제목·날짜·완료 상태뿐이다. id는 항목을 구분하는 임의 값이다. */
export interface Deadline {
  id: string;
  title: string;
  /** YYYY-MM-DD */
  date: string;
  done: boolean;
}
