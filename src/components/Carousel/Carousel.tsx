import type { Key, ReactNode } from "react";
import type { useCarousel } from "./Carousel.module";
import "./Carousel.css";

interface CarouselProps<T> {
  label: string;
  items: T[];
  index: number | null;
  itemKey: (item: T) => Key;
  renderSlide: (item: T, index: number) => ReactNode;
  overlay?: ReactNode;
  controls: ReturnType<typeof useCarousel>;
  className?: string;
  instant?: boolean;
}

export function Carousel<T>({
  label,
  items,
  index,
  itemKey,
  renderSlide,
  overlay,
  controls,
  className = "",
  instant,
}: CarouselProps<T>) {
  return (
    <div
      className={`carousel ${className}`}
      role="region"
      tabIndex={0}
      aria-roledescription="carousel"
      aria-label={label}
      data-instant={instant || undefined}
      {...controls.gestures}
    >
      <div
        className="carousel-track"
        style={{
          transform: `translateX(calc(${index ?? 0} * (var(--carousel-slide-offset, 0px) - 100%)))`,
        }}
      >
        {items.map((item, slideIndex) => (
          <article
            key={itemKey(item)}
            className="carousel-slide"
            aria-hidden={slideIndex !== index}
            data-active={slideIndex === index || undefined}
          >
            {renderSlide(item, slideIndex)}
          </article>
        ))}
      </div>
      {overlay}
    </div>
  );
}
