import Highlight from '@tiptap/extension-highlight';
import Placeholder from '@tiptap/extension-placeholder';
import { Color, FontSize, TextStyle } from '@tiptap/extension-text-style';
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { useEffect, type CSSProperties } from 'react';

const TEXT_COLORS = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#0ea5e9', '#6366f1', '#a855f7', '#ec4899'];
const HIGHLIGHTS = ['#fef08a', '#bbf7d0', '#bfdbfe', '#fbcfe8', '#fed7aa'];
const SIZES = [
  { label: 'Small', value: '13px' },
  { label: 'Normal', value: '' },
  { label: 'Large', value: '19px' },
  { label: 'Huge', value: '26px' },
];

interface Props {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
}

export function RichEditor({ value, onChange, placeholder = 'Add notes…' }: Props) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: { openOnClick: false } }),
      TextStyle,
      Color,
      FontSize,
      Highlight.configure({ multicolor: true }),
      Placeholder.configure({ placeholder }),
    ],
    content: value,
    onUpdate: ({ editor }) => onChange(editor.isEmpty ? '' : editor.getHTML()),
  });

  // When a different task is opened, load its notes into the editor.
  useEffect(() => {
    if (editor && value !== editor.getHTML() && !(value === '' && editor.isEmpty)) {
      editor.commands.setContent(value, { emitUpdate: false });
    }
  }, [editor, value]);

  if (!editor) return null;
  return (
    <div className="rich-editor">
      <Toolbar editor={editor} />
      <EditorContent editor={editor} className="rich-editor__content" />
    </div>
  );
}

function Toolbar({ editor }: { editor: Editor }) {
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      underline: e.isActive('underline'),
      strike: e.isActive('strike'),
      h2: e.isActive('heading', { level: 2 }),
      bullet: e.isActive('bulletList'),
      ordered: e.isActive('orderedList'),
      fontSize: (e.getAttributes('textStyle').fontSize as string | undefined) ?? '',
    }),
  });

  const btn = (active: boolean, label: string, title: string, run: () => void, style?: CSSProperties) => (
    <button
      type="button"
      className={`tb-btn${active ? ' is-active' : ''}`}
      title={title}
      style={style}
      onMouseDown={(e) => e.preventDefault()} // keep the text selection
      onClick={run}
    >
      {label}
    </button>
  );

  const chain = () => editor.chain().focus();

  return (
    <div className="toolbar" role="toolbar" aria-label="Formatting">
      {btn(s.bold, 'B', 'Bold (⌘B)', () => chain().toggleBold().run(), { fontWeight: 700 })}
      {btn(s.italic, 'I', 'Italic (⌘I)', () => chain().toggleItalic().run(), { fontStyle: 'italic' })}
      {btn(s.underline, 'U', 'Underline (⌘U)', () => chain().toggleUnderline().run(), { textDecoration: 'underline' })}
      {btn(s.strike, 'S', 'Strikethrough', () => chain().toggleStrike().run(), { textDecoration: 'line-through' })}
      <span className="tb-sep" />
      {btn(s.h2, 'H', 'Heading', () => chain().toggleHeading({ level: 2 }).run())}
      {btn(s.bullet, '•', 'Bullet list', () => chain().toggleBulletList().run())}
      {btn(s.ordered, '1.', 'Numbered list', () => chain().toggleOrderedList().run())}
      <span className="tb-sep" />
      <select
        className="tb-select"
        title="Text size"
        value={s.fontSize}
        onChange={(e) => (e.target.value ? chain().setFontSize(e.target.value).run() : chain().unsetFontSize().run())}
      >
        {SIZES.map((size) => (
          <option key={size.label} value={size.value}>
            {size.label}
          </option>
        ))}
      </select>
      <span className="tb-sep" />
      <div className="tb-swatches" title="Text colour">
        {TEXT_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            className="swatch"
            style={{ background: c }}
            aria-label={`Text colour ${c}`}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => chain().setColor(c).run()}
          />
        ))}
        <button
          type="button"
          className="swatch swatch--clear"
          aria-label="Reset text colour"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => chain().unsetColor().run()}
        />
      </div>
      <span className="tb-sep" />
      <div className="tb-swatches" title="Highlight">
        {HIGHLIGHTS.map((c) => (
          <button
            key={c}
            type="button"
            className="swatch swatch--square"
            style={{ background: c }}
            aria-label={`Highlight ${c}`}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => chain().toggleHighlight({ color: c }).run()}
          />
        ))}
      </div>
    </div>
  );
}
