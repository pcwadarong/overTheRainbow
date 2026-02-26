import { useEffect, useMemo, useState } from 'react';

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
  const coloredData = useMemo(
    () =>
      data.map((letter) => ({
        id: letter.id,
        color:
          GradientColors[Math.floor(Math.random() * GradientColors.length)],
      })),
    [data],
  );

  const iconLayouts = useMemo(() => {
    const positions: PositionProps[] = [];
    return coloredData.map(({ id, color }) => {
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
      };
    });
  }, [baseSize, coloredData, xLimit, yLimit]);

  return (
    <div className="absolute inset-0 z-20 overflow-hidden">
      {iconLayouts.map(({ id, color, x, y, size }) => (
        <RandomComp
          key={`${id}-${baseSize}-${x.toFixed(0)}-${y.toFixed(0)}`}
          id={id}
          x={x}
          y={y}
          size={size}
          gradient={color}
          onClick={onClick}
          isInteractionEnabled={isInteractionEnabled}
        />
      ))}
    </div>
  );
};

export default Letters;
