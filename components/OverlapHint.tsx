import { Pressable, StyleSheet, View } from 'react-native';
import type { OverlapStyle, WindowData } from '../types/windows';

function fullyCovered(back: WindowData, fronts: WindowData[]) {
  // Between successive vertical edges the same windows cover the whole strip.
  const right = back.x + back.width;
  const bottom = back.y + back.height;
  const starts = new Set([back.x]);
  for (const front of fronts) {
    if (front.x > back.x) starts.add(front.x);
    if (front.x + front.width < right) starts.add(front.x + front.width);
  }
  fronts.sort((a, b) => a.y - b.y);
  for (const x of starts) {
    let y = back.y;
    for (const front of fronts) {
      if (front.y > y) break;
      if (front.x <= x && x < front.x + front.width) {
        y = Math.max(y, front.y + front.height);
      }
    }
    if (y < bottom) return false;
  }
  return true;
}

export function getWindowOverlaps(windows: WindowData[], hiddenOnly: boolean) {
  // Match the canvas paint order, including sibling order for equal zIndex.
  const stack = windows.filter((win) => !win.alwaysVisible);
  stack.sort((a, b) => a.zIndex - b.zIndex);
  const masks = new Map<string, string>();
  const covered = new Map<string, WindowData>();
  const hiddenCenters = new Set<string>();

  for (const [index, back] of stack.entries()) {
    const fronts = stack
      .slice(index + 1)
      .filter(
        (front) =>
          !!front.alwaysOnTop === !!back.alwaysOnTop &&
          back.x < front.x + front.width &&
          back.y < front.y + front.height &&
          front.x < back.x + back.width &&
          front.y < back.y + back.height,
      );
    if (!fronts.length || (hiddenOnly && !fullyCovered(back, fronts))) {
      continue;
    }

    covered.set(back.id, back);
    const cx = back.x + back.width / 2;
    const cy = back.y + back.height / 2;
    for (const front of fronts) {
      // Exclude a translucent rectangle from an opaque mask for each hint.
      const inset = front.windowStyle?.borderWidth ?? 0;
      const x = back.x - front.x - inset;
      const y = back.y - front.y - inset;
      const base = masks.get(front.id) ?? 'linear-gradient(black, black)';
      masks.set(
        front.id,
        `linear-gradient(#0007, #0007) ${x}px ${y}px / ${back.width}px ${back.height}px no-repeat exclude, ${base}`,
      );
      if (
        cx >= front.x &&
        cx < front.x + front.width &&
        cy >= front.y &&
        cy < front.y + front.height
      ) {
        hiddenCenters.add(back.id);
      }
    }
  }

  return { masks, covered, hiddenCenters };
}

type OverlapHintProps = {
  window: WindowData;
  zIndex: number;
  style: OverlapStyle | undefined;
  highlighted: boolean;
  showOutline: boolean;
  showTarget: boolean;
  onHover: (id: string | null) => void;
  onFocus: () => void;
};

export function OverlapHint({
  window,
  zIndex,
  style,
  highlighted,
  showOutline,
  showTarget,
  onHover,
  onFocus,
}: OverlapHintProps) {
  const { id, x, y, width, height, windowStyle } = window;
  return (
    <View
      pointerEvents="box-none"
      style={{
        position: 'absolute',
        left: x,
        top: y,
        width,
        height,
        zIndex,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      {showOutline && (
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              borderRadius: windowStyle?.borderRadius ?? 0,
              borderColor: style?.borderColor ?? '#fff',
              borderWidth: 2,
              borderStyle: highlighted ? 'solid' : 'dashed',
              opacity: highlighted ? 1 : 0.9,
              backgroundColor: highlighted
                ? (style?.backgroundColor ?? 'rgba(255,255,255,0.3)')
                : 'transparent',
            },
          ]}
        />
      )}
      {showTarget && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Bring ${id} to front`}
          onHoverIn={() => onHover(id)}
          onHoverOut={() => onHover(null)}
          onFocus={() => onHover(id)}
          onBlur={() => onHover(null)}
          onPress={() => {
            onHover(null);
            onFocus();
          }}
          style={styles.target}>
          <View style={[styles.layer, styles.back]} />
          <View style={[styles.layer, styles.front]} />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  target: {
    width: 32,
    height: 32,
    borderRadius: 6,
    backgroundColor: 'rgba(0,0,0,0.7)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.5)',
  },
  layer: {
    position: 'absolute',
    width: 12,
    height: 10,
    borderRadius: 2,
    borderWidth: 1.5,
    borderColor: '#fff',
  },
  back: { top: 12, left: 7 },
  front: { top: 8, left: 11, backgroundColor: '#333' },
});
