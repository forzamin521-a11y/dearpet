import type { MetadataRoute } from "next";

/** 홈 화면에 추가했을 때의 이름·아이콘·전체 화면 표시 설정 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "DearPet — 애견미용 예약관리",
    short_name: "DearPet",
    description: "애견미용 매장을 위한 예약·고객·매출 관리 서비스",
    lang: "ko",
    start_url: "/reservations",
    scope: "/",
    display: "standalone",
    background_color: "#fff8f7",
    theme_color: "#fff8f7",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
