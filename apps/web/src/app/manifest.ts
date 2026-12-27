import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Krikbuzz Live",
    short_name: "Krikbuzz",
    description: "Follow live cricket and reopen the last saved scorecard offline.",
    start_url: "/",
    display: "standalone",
    background_color: "#0b1514",
    theme_color: "#14241f",
    icons: [192, 512].map((size) => ({
      src: `/krikbuzz-${size}.png`,
      sizes: `${size}x${size}`,
      type: "image/png",
    })),
  };
}
