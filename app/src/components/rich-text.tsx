import { Fragment } from 'react';
import { StyleSheet, View, type TextStyle } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * Event text with the import's formatting (ingest/src/lib/clean-text.ts): paragraphs separated by a blank
 * line, "- " bullets (lines right under a bullet belong to it), **bold**, and line breaks. Anything else shows
 * as written, so plain text from any source still reads fine.
 *
 * `maxChars` shows the opening only (whole paragraphs and bullets, up to about that many characters) for a
 * "Read more" preview.
 */
type Block = { kind: 'para'; text: string } | { kind: 'list'; items: string[] };

export function parseRichText(text: string): Block[] {
  const blocks: Block[] = [];
  for (const chunk of text.split(/\n{2,}/)) {
    const lines = chunk.split('\n').map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    if (/^[-•]\s/.test(lines[0])) {
      const items: string[] = [];
      for (const l of lines) {
        if (/^[-•]\s/.test(l)) items.push(l.replace(/^[-•]\s+/, ''));
        else items[items.length - 1] += `\n${l}`;
      }
      // Bullets separated by blank lines are still one list.
      const last = blocks[blocks.length - 1];
      if (last?.kind === 'list') last.items.push(...items);
      else blocks.push({ kind: 'list', items });
    } else {
      blocks.push({ kind: 'para', text: lines.join('\n') });
    }
  }
  return blocks;
}

/** "Bring **cash** for parking" → the words with the bold parts in bold. */
function Inline({ text, style }: { text: string; style?: TextStyle }) {
  const parts = text.split(/\*\*(.+?)\*\*/g);
  return (
    <ThemedText style={style}>
      {parts.map((p, i) =>
        i % 2 ? (
          <ThemedText key={i} style={[style, styles.bold]}>
            {p}
          </ThemedText>
        ) : (
          <Fragment key={i}>{p}</Fragment>
        ),
      )}
    </ThemedText>
  );
}

export function RichText({ text, style, maxChars }: { text: string; style?: TextStyle; maxChars?: number }) {
  const theme = useTheme();
  let blocks = parseRichText(text);
  if (maxChars) {
    const shown: Block[] = [];
    let used = 0;
    for (const b of blocks) {
      if (shown.length && used >= maxChars) break;
      if (b.kind === 'list') {
        const items: string[] = [];
        for (const it of b.items) {
          if (items.length && used >= maxChars) break;
          items.push(it);
          used += it.length;
        }
        shown.push({ kind: 'list', items });
      } else {
        shown.push(b);
        used += b.text.length;
      }
    }
    blocks = shown;
  }

  return (
    <View style={styles.wrap}>
      {blocks.map((b, i) =>
        b.kind === 'para' ? (
          <Inline key={i} text={b.text} style={style} />
        ) : (
          <View key={i} style={styles.list}>
            {b.items.map((item, j) => (
              <View key={j} style={styles.item}>
                <View style={[styles.dot, { backgroundColor: theme.tint }]} />
                <View style={{ flex: 1 }}>
                  <Inline text={item} style={style} />
                </View>
              </View>
            ))}
          </View>
        ),
      )}
    </View>
  );
}

/** The text without formatting marks, for one-line places (cards, share text, accessibility). */
export function plainRichText(text: string): string {
  return text.replace(/\*\*/g, '').replace(/^[-•]\s+/gm, '');
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.three },
  list: { gap: Spacing.two + 2 },
  item: { flexDirection: 'row', gap: Spacing.two + 2 },
  // Sits on the first line of the item (the text's line height is about 24).
  dot: { width: 6, height: 6, borderRadius: 3, marginTop: 9 },
  bold: { fontWeight: 700 },
});
