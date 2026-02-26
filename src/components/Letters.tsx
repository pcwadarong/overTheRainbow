import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { LetterProps, PositionProps } from '../types';
import { pickIconPosition } from '../utils/pickRandomPosition';
import { GradientColors } from './../constants/gradientColors';
import RandomComp from './RandomComp';

interface LettersProps {
  data: LetterProps[];
  onClick: (letter: string) => void;
  isInteractionEnabled: boolean;
}

const Letters: React.FC<LettersProps> = ({
  data,
  onClick,
  isInteractionEnabled,
}) => {
  const [windowWidth, setWindowWidth] = useState(
    typeof window !== 'undefined' ? window.innerWidth : 1920,
  );
  const [windowHeight, setWindowHeight] = useState(
    typeof window !== 'undefined' ? window.innerHeight : 1080,
  );
  const [baseSize, setBaseSize] = useState(
    windowWidth < 540 ? 150 : windowWidth < 1024 ? 200 : 300,
  );
  const prefetchedImageURLs = useRef(new Set<string>());

  //debouncing - windowWidth, baseSize
  useEffect(() => {
    let timeoutId: NodeJS.Timeout | null = null;

    const handleResize = () => {
      if (timeoutId) clearTimeout(timeoutId);
      timeoutId = setTimeout(() => {
        const width = window.innerWidth;
        setWindowWidth(width);
        setWindowHeight(window.innerHeight);

        if (width < 540) setBaseSize(150);
        else if (width < 1024) setBaseSize(200);
        else setBaseSize(300);
      }, 200);
    };

    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, []);

  const xLimit = useMemo(() => {
    if (baseSize === 150) return 540;
    if (baseSize === 200) return 1024;
    return 1920;
  }, [baseSize]);

  const yLimit = useMemo(() => windowHeight, [windowHeight]);
  const prefetchImage = useCallback((imageURL?: string | null) => {
    if (!imageURL) return;
    if (prefetchedImageURLs.current.has(imageURL)) return;

    const image = new Image();
    image.src = imageURL;
    prefetchedImageURLs.current.add(imageURL);
  }, []);

  const coloredData = useMemo(
    () =>
      data.map((letter) => ({
        id: letter.id,
        imageURL: letter.imageURL,
        color:
          GradientColors[Math.floor(Math.random() * GradientColors.length)],
      })),
    [data],
  );

  const iconLayouts = useMemo(() => {
    const positions: PositionProps[] = [];
    return coloredData.map(({ id, color, imageURL }) => {
      const { x, y, size } = pickIconPosition(
        baseSize,
        xLimit,
        yLimit,
        positions,
      );
      return {
        id,
        color,
        x,
        y,
        size: size ?? baseSize,
        imageURL,
      };
    });
  }, [baseSize, coloredData, xLimit, yLimit]);

  return (
    <div className="absolute inset-0 z-20 overflow-hidden">
      {iconLayouts.map(({ id, color, x, y, size, imageURL }) => (
        <RandomComp
          key={`${id}-${baseSize}-${x.toFixed(0)}-${y.toFixed(0)}`}
          id={id}
          x={x}
          y={y}
          size={size}
          gradient={color}
          imageURL={imageURL}
          onClick={onClick}
          onPrefetchImage={prefetchImage}
          isInteractionEnabled={isInteractionEnabled}
        />
      ))}
    </div>
  );
};

export default Letters;
