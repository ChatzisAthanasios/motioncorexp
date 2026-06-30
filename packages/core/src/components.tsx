import { Children, isValidElement, useContext } from 'react';
import type { FC, ReactNode, ReactElement } from 'react';
import { FrameContext, SequenceContext } from './contexts';

export interface SequenceProps {
  from: number;
  durationInFrames: number;
  children: ReactNode;
}

/**
 * Time-shifts its children so they see frame 0 at composition frame `from`.
 * Children outside [from, from + durationInFrames) are unmounted (not hidden),
 * so off-screen sequences cost nothing and cannot leak frame state. See SPEC §6.3.
 */
export const Sequence: FC<SequenceProps> = ({ from, durationInFrames, children }) => {
  const parent = useContext(SequenceContext);
  const frame = useContext(FrameContext);
  const cumulatedFrom = (parent?.cumulatedFrom ?? 0) + from;
  const local = frame - cumulatedFrom;
  if (local < 0 || local >= durationInFrames) return null;
  return <SequenceContext.Provider value={{ cumulatedFrom }}>{children}</SequenceContext.Provider>;
};

export interface SeriesProps {
  children: ReactNode;
}

/**
 * Lays its children back-to-back. Each child must carry a `durationInFrames`
 * prop; the Nth child starts when the previous ones have elapsed.
 */
export const Series: FC<SeriesProps> = ({ children }) => {
  let offset = 0;
  const items = Children.toArray(children).filter(isValidElement) as ReactElement<{ durationInFrames?: number }>[];
  return (
    <>
      {items.map((child, i) => {
        const dur = Number(child.props.durationInFrames ?? 0);
        const from = offset;
        offset += dur;
        return (
          <Sequence key={i} from={from} durationInFrames={dur}>
            {child}
          </Sequence>
        );
      })}
    </>
  );
};

export interface AudioProps {
  src: string;
  startFrom?: number;
  endAt?: number;
  volume?: number | ((frame: number) => number);
}

/**
 * Phase 0 stub: renders nothing and registers no audio asset. The real
 * asset-manifest collection (consumed by the encoder for muxing) lands in
 * Phase 3 — see SPEC §13.4.
 */
export const Audio: FC<AudioProps> = () => null;
