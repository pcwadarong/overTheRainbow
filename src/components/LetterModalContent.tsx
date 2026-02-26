import { useEffect, useState } from 'react';

import { LetterProps } from '../types';

interface LetterModalContentProps {
  letter: LetterProps;
  id: string | null;
}

const LetterModalContent = ({ letter, id }: LetterModalContentProps) => {
  const [isImageLoaded, setIsImageLoaded] = useState(false);
  const [isImageError, setIsImageError] = useState(false);

  useEffect(() => {
    setIsImageLoaded(false);
    setIsImageError(false);
  }, [letter.imageURL]);

  return (
    <>
      {letter.imageURL && (
        <div className="relative w-56 h-56 border-2 overflow-hidden border-neutral-100 rounded-full bg-white/40">
          {!isImageLoaded && !isImageError && (
            <div className="absolute inset-0 animate-pulse bg-white/40" />
          )}
          <img
            src={letter.imageURL}
            alt={`Letter #${id}`}
            className={`w-full h-full object-cover transition-opacity duration-300 ${
              isImageLoaded ? 'opacity-100' : 'opacity-0'
            }`}
            onLoad={() => setIsImageLoaded(true)}
            onError={() => setIsImageError(true)}
          />
        </div>
      )}
      <p className="text-font whitespace-pre-line">{letter.content}</p>
    </>
  );
};

export default LetterModalContent;
