/**
 * VacancyCarousel - Auto-sliding carousel for featured vacancies
 * Uses native UI patterns, similar to SchoolCard carousel on landing page
 */

'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { VacancyCard } from './vacancy-card';
import type { JobVacancy } from '@/lib/types/vacancy';

interface VacancyCarouselProps {
  vacancies: JobVacancy[];
  autoSlide?: boolean;
  slideInterval?: number;
  showControls?: boolean;
  maxVisible?: number;
}

export function VacancyCarousel({
  vacancies,
  autoSlide = true,
  slideInterval = 5000,
  showControls = true,
  maxVisible = 3,
}: VacancyCarouselProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isHovered, setIsHovered] = useState(false);
  const [touchStart, setTouchStart] = useState<number | null>(null);
  const carouselRef = useRef<HTMLDivElement>(null);
  const intervalRef = useRef<NodeJS.Timeout | null>(null);

  const totalSlides = Math.max(0, vacancies.length - maxVisible + 1);

  // Auto-slide effect
  useEffect(() => {
    if (!autoSlide || totalSlides <= 1) return;

    intervalRef.current = setInterval(() => {
      if (!isHovered) {
        setCurrentIndex((prev) => (prev + 1) % totalSlides);
      }
    }, slideInterval);

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [autoSlide, slideInterval, isHovered, totalSlides]);

  // Pause on hover
  const handleMouseEnter = useCallback(() => setIsHovered(true), []);
  const handleMouseLeave = useCallback(() => setIsHovered(false), []);

  // Touch swipe support
  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    setTouchStart(e.touches[0].clientX);
  }, []);

  const handleTouchEnd = useCallback((e: React.TouchEvent) => {
    if (touchStart === null) return;
    const touchEnd = e.changedTouches[0].clientX;
    const diff = touchStart - touchEnd;

    if (Math.abs(diff) > 50) {
      if (diff > 0) {
        // Swipe left - next
        setCurrentIndex((prev) => Math.min(prev + 1, totalSlides - 1));
      } else {
        // Swipe right - previous
        setCurrentIndex((prev) => Math.max(prev - 1, 0));
      }
    }
    setTouchStart(null);
  }, [touchStart, totalSlides]);

  // Keyboard navigation
  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'ArrowLeft') {
      setCurrentIndex((prev) => Math.max(prev - 1, 0));
    } else if (e.key === 'ArrowRight') {
      setCurrentIndex((prev) => Math.min(prev + 1, totalSlides - 1));
    }
  }, [totalSlides]);

  const goToSlide = useCallback((index: number) => {
    setCurrentIndex(Math.max(0, Math.min(index, totalSlides - 1)));
  }, [totalSlides]);

  const goToPrev = useCallback(() => {
    setCurrentIndex((prev) => Math.max(prev - 1, 0));
  }, []);

  const goToNext = useCallback(() => {
    setCurrentIndex((prev) => Math.min(prev + 1, totalSlides - 1));
  }, [totalSlides]);

  if (vacancies.length === 0) {
    return (
      <div className="glass-card p-8 text-center" style={{ '--border': 'hsl(var(--border))' }}>
        <svg className="mx-auto h-12 w-12" style={{ color: 'hsl(var(--text-tertiary))' }} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21 13.255A23.931 23.931 0 0112 15c-3.183 0-6.22-.62-9-1.745M16 6V4a2 2 0 00-2-2h-4a2 2 0 00-2 2v2m4 6h.01M5 20h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"/></svg>
        <p className="mt-4" style={{ color: 'hsl(var(--text-secondary))' }}>No job vacancies available at the moment.</p>
      </div>
    );
  }

  const visibleVacancies = vacancies.slice(currentIndex, currentIndex + maxVisible);

  return (
    <div
      ref={carouselRef}
      className="relative"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onKeyDown={handleKeyDown}
      role="region"
      aria-label="Featured job vacancies carousel"
    >
      {/* Carousel viewport */}
      <div className="overflow-hidden">
        <div
          className="flex transition-transform duration-500 ease-out"
          style={{
            transform: `translateX(-${(currentIndex / totalSlides) * 100}%)`,
            width: `${totalSlides * 100}%`,
          }}
        >
          {vacancies.map((vacancy, index) => (
            <div
              key={vacancy.id}
              className="w-full flex-shrink-0 px-2"
              style={{ width: `${100 / totalSlides}%` }}
            >
              <VacancyCard vacancy={vacancy} variant="featured" showTenant />
            </div>
          ))}
        </div>
      </div>

      {/* Navigation controls */}
      {showControls && totalSlides > 1 && (
        <>
          <button
            type="button"
            onClick={goToPrev}
            disabled={currentIndex === 0}
            className="absolute left-0 top-1/2 -translate-y-1/2 -translate-x-3 z-10 p-2 rounded-full transition-opacity disabled:opacity-30 disabled:cursor-not-allowed"
            style={{
              backgroundColor: 'hsl(var(--bg-secondary))',
              border: '1px solid hsl(var(--border))',
              color: 'hsl(var(--text-primary))',
            }}
            aria-label="Previous vacancies"
            aria-disabled={currentIndex === 0}
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7"/></svg>
          </button>

          <button
            type="button"
            onClick={goToNext}
            disabled={currentIndex >= totalSlides - 1}
            className="absolute right-0 top-1/2 -translate-y-1/2 translate-x-3 z-10 p-2 rounded-full transition-opacity disabled:opacity-30 disabled:cursor-not-allowed"
            style={{
              backgroundColor: 'hsl(var(--bg-secondary))',
              border: '1px solid hsl(var(--border))',
              color: 'hsl(var(--text-primary))',
            }}
            aria-label="Next vacancies"
            aria-disabled={currentIndex >= totalSlides - 1}
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7"/></svg>
          </button>

          {/* Dot indicators */}
          <div className="flex justify-center gap-2 mt-4">
            {Array.from({ length: totalSlides }, (_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => goToSlide(i)}
                className={`w-2 h-2 rounded-full transition-all ${
                  i === currentIndex ? 'w-6' : ''
                }`}
                style={{
                  backgroundColor: i === currentIndex
                    ? 'hsl(var(--accent))'
                    : 'hsl(var(--text-tertiary) / 0.4)',
                }}
                aria-label={`Go to slide ${i + 1}`}
                aria-current={i === currentIndex ? 'true' : 'false'}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}