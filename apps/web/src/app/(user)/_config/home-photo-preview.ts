// 첨부한 사진의 로컬 디자인 검토용 구성이다. CMS의 운영 공개 상태를 대체하지 않는다.
export const homePhotoPreview = [
  {
    file: "01-qwer-lights",
    name: "QWER 무대와 응원봉",
    alt: "QWER 조명 앞에서 여러 색 응원봉을 흔드는 관객들",
    position: "50% 50%",
  },
  {
    file: "02-audience-colors",
    name: "함께 물든 객석",
    alt: "분홍색·초록색·파란색 응원봉으로 빛나는 객석",
    position: "50% 50%",
  },
  {
    file: "03-confetti-lightstick",
    name: "색종이와 응원봉",
    alt: "색종이가 쏟아지는 무대와 관객의 응원봉",
    position: "50% 50%",
  },
  {
    file: "04-pastel-stage",
    name: "파스텔 무대와 응원봉",
    alt: "파스텔 하늘 배경의 QWER 무대와 응원봉",
    position: "50% 75%",
  },
  {
    file: "05-red-stage",
    name: "붉은 조명 속 응원",
    alt: "붉은 조명의 무대에서 노래하는 멤버와 관객들",
    position: "50% 25%",
  },
  {
    file: "06-festival-crowd",
    name: "페스티벌의 함성",
    alt: "야외 무대의 QWER 멤버들과 응원하는 관객들",
    position: "50% 50%",
  },
  {
    file: "07-guitar-salute",
    name: "기타를 들어 올린 순간",
    alt: "기타를 머리 위로 들어 올린 멤버와 환호하는 관객들",
    position: "50% 25%",
  },
  {
    file: "08-night-lightsticks",
    name: "밤을 채운 응원봉",
    alt: "어두운 공연장을 채운 여러 색 응원봉",
    position: "50% 50%",
  },
].map(({ file, ...photo }) => ({ ...photo, src: `/design-preview/home-photos/${file}.webp` }));
