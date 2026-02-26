import { memo, useMemo, useRef } from 'react';

import randomCompStyles from '../styles/randomComp.module.css';
import { LetterBtnProps } from '../types';
import CircleIcon from './shapes/Circle';
import CloudIcon from './shapes/Cloud';
import HeartIcon from './shapes/Heart';
import StarIcon from './shapes/Star';

const ICON_COMPONENTS = [CircleIcon, HeartIcon, StarIcon, CloudIcon] as const;

const RandomComp = memo(
  ({
    id,
    x,
    y,
    size,
    gradient,
    imageURL,
    onClick,
    onPrefetchImage,
    isInteractionEnabled = true,
  }: LetterBtnProps) => {
    // IconComponent는 첫 렌더링 시 한 번만 선택되도록 설정
    const IconComponent = useMemo(() => {
      return ICON_COMPONENTS[Math.floor(Math.random() * 4)];
    }, []);

    // 랜덤 duration 값 useRef로 생성
    const randomDuration = useRef(Math.random() * 4 + 8).current;
    const randomDelay = useRef(Math.random() * -randomDuration).current;
    const handlePrefetch = () => {
      onPrefetchImage?.(imageURL);
    };

    return (
      <div
        className={`${randomCompStyles.float} absolute translate-x-[-50%] translate-y-[-50%]`}
        style={{
          top: y,
          left: x,
          willChange: 'transform',
          animationDuration: `${randomDuration}s`,
          animationDelay: `${randomDelay}s`,
          animationPlayState: isInteractionEnabled ? 'running' : 'paused',
        }}
      >
        <button
          type="button"
          onMouseEnter={handlePrefetch}
          onFocus={handlePrefetch}
          onTouchStart={handlePrefetch}
          onClick={() => {
            if (!isInteractionEnabled) return;
            handlePrefetch();
            onClick(id);
          }}
          disabled={!isInteractionEnabled}
          aria-label={`Letter Button ${id}`}
          className="transition-transform duration-300 ease-in-out hover:scale-110 active:scale-90 focus:scale-90 flex justify-center items-center"
        >
          <IconComponent gradient={gradient} width={size} height={size} />
        </button>
      </div>
    );
  },
);

RandomComp.displayName = 'RandomComp';

export default RandomComp;
