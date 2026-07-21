import { Carousel } from "antd";
import { LeftOutlined, RightOutlined } from "@ant-design/icons";
import "./BannerCarousel.css";

export interface BannerItem {
  id: string;
  title: string;
  image_url: string;
  link_url: string;
  sort_order: number;
  is_active: boolean;
  start_time?: string;
  end_time?: string;
}

interface BannerCarouselProps {
  banners: BannerItem[];
  loading?: boolean;
  autoplayDuration?: number;
}

export function BannerCarousel({ banners, loading = false, autoplayDuration = 5000 }: BannerCarouselProps) {
  if (loading) {
    return (
      <div className="banner-carousel-container banner-loading">
        <div className="banner-skeleton" />
      </div>
    );
  }

  if (!banners || banners.length === 0) {
    return null;
  }

  const handleBannerClick = (linkUrl: string) => {
    if (linkUrl) {
      window.open(linkUrl, "_blank", "noopener,noreferrer");
    }
  };

  return (
    <div className="banner-carousel-container">
      <Carousel
        autoplay={banners.length > 1}
        autoplaySpeed={autoplayDuration}
        arrows={banners.length > 1}
        dotPosition="bottom"
        effect="fade"
      >
        {banners.map((banner) => (
          <div key={banner.id} className="banner-slide">
            <div
              className="banner-content"
              onClick={() => handleBannerClick(banner.link_url)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  handleBannerClick(banner.link_url);
                }
              }}
            >
              <img
                src={banner.image_url}
                alt={banner.title}
                className="banner-image"
                loading="lazy"
              />
              <div className="banner-overlay">
                <div className="banner-title">{banner.title}</div>
              </div>
            </div>
          </div>
        ))}
      </Carousel>
      
      <button className="banner-arrow banner-arrow-left" aria-label="上一张">
        <LeftOutlined />
      </button>
      <button className="banner-arrow banner-arrow-right" aria-label="下一张">
        <RightOutlined />
      </button>
    </div>
  );
}

export default BannerCarousel;