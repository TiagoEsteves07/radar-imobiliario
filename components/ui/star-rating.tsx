import { Star } from 'lucide-react';
import { ratingStars } from '@/lib/model';

export function StarRating({ score }: { score?: number | null }) {
  const stars = ratingStars(score);
  if (!stars) return null;

  const label = stars === 1 ? '1 de 5 estrelas' : `${stars} de 5 estrelas`;
  return (
    <span
      className="star-rating"
      role="meter"
      aria-label="Avaliação indicativa"
      aria-valuemin={1}
      aria-valuemax={5}
      aria-valuenow={stars}
      aria-valuetext={label}
      title={label}
    >
      {[1, 2, 3, 4, 5].map((star) => (
        <Star
          key={star}
          className={star <= stars ? 'filled' : undefined}
          aria-hidden="true"
        />
      ))}
    </span>
  );
}
