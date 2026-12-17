import { Sheet } from '@/components/ui/Sheet';
import { sizeWord } from '@/lib/verdict';

interface Props { sizes: { size: string; gone: boolean }[]; onPick: (size: string) => void; onClose: () => void; /** Going on without a size, where that makes sense. */ onSkip?: () => void }

/** Asks before anything is saved or opened for a size nobody chose. */
export function WhichSize({ sizes, onPick, onClose, onSkip }: Props) {
  return (
    <Sheet title="Which size?" onClose={onClose}>
      <div className="stack wide">
        <p className="small soft">Forma cannot advise one for this piece yet, so this one is up to you.</p>
        <div className="choices">{sizes.map(({ size, gone }) => (
          <button key={size} type="button" className="button quiet" aria-label={`${size}, ${sizeWord(size)}${gone ? ', sold out' : ''}`} onClick={() => onPick(size)}><span className={gone ? 'gone' : undefined}>{size}</span></button>
        ))}</div>
        {onSkip && <p><button type="button" className="plain" onClick={onSkip}>Choose it at the shop</button></p>}
      </div>
    </Sheet>
  );
}
