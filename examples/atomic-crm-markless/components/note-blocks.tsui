// acrm/misc/Markdown.tsx's text, with elements of the page's own (lib/note-blocks.ts). The parts of a line are written out for each
// kind of block: a component of them would need an element around them, which the original has not. Plain text
// is in a <span>, as a row of such a list must be one element.
import type { NoteBlock } from '../lib/note-blocks.ts';

export function NoteBlocks({ blocks, cls }: { blocks: NoteBlock[] | null | undefined; cls: string }) @{
	<div class={cls} hidden={!blocks}>
		@for (const b of blocks ?? []; key b.key) {
			@switch (b.kind) {
				@case 'h1': { <h1>@for (const i of b.inlines; key i.key) { @switch (i.kind) { @case 'strong': { <strong>{i.text}</strong> } @case 'em': { <em>{i.text}</em> } @case 'del': { <del>{i.text}</del> } @case 'code': { <code>{i.text}</code> } @case 'link': { <a href={i.href}>{i.text}</a> } @case 'br': { <br /> } @default: { <span>{i.text}</span> } } }</h1> }
				@case 'h2': { <h2>@for (const i of b.inlines; key i.key) { @switch (i.kind) { @case 'strong': { <strong>{i.text}</strong> } @case 'em': { <em>{i.text}</em> } @case 'del': { <del>{i.text}</del> } @case 'code': { <code>{i.text}</code> } @case 'link': { <a href={i.href}>{i.text}</a> } @case 'br': { <br /> } @default: { <span>{i.text}</span> } } }</h2> }
				@case 'h3': { <h3>@for (const i of b.inlines; key i.key) { @switch (i.kind) { @case 'strong': { <strong>{i.text}</strong> } @case 'em': { <em>{i.text}</em> } @case 'del': { <del>{i.text}</del> } @case 'code': { <code>{i.text}</code> } @case 'link': { <a href={i.href}>{i.text}</a> } @case 'br': { <br /> } @default: { <span>{i.text}</span> } } }</h3> }
				@case 'ul': { <ul>@for (const item of b.items; key item.key) { <li>@for (const i of item.inlines; key i.key) { @switch (i.kind) { @case 'strong': { <strong>{i.text}</strong> } @case 'em': { <em>{i.text}</em> } @case 'del': { <del>{i.text}</del> } @case 'code': { <code>{i.text}</code> } @case 'link': { <a href={i.href}>{i.text}</a> } @case 'br': { <br /> } @default: { <span>{i.text}</span> } } }</li> }</ul> }
				@case 'ol': { <ol>@for (const item of b.items; key item.key) { <li>@for (const i of item.inlines; key i.key) { @switch (i.kind) { @case 'strong': { <strong>{i.text}</strong> } @case 'em': { <em>{i.text}</em> } @case 'del': { <del>{i.text}</del> } @case 'code': { <code>{i.text}</code> } @case 'link': { <a href={i.href}>{i.text}</a> } @case 'br': { <br /> } @default: { <span>{i.text}</span> } } }</li> }</ol> }
				@case 'quote': { <blockquote><p>@for (const i of b.inlines; key i.key) { @switch (i.kind) { @case 'strong': { <strong>{i.text}</strong> } @case 'em': { <em>{i.text}</em> } @case 'del': { <del>{i.text}</del> } @case 'code': { <code>{i.text}</code> } @case 'link': { <a href={i.href}>{i.text}</a> } @case 'br': { <br /> } @default: { <span>{i.text}</span> } } }</p></blockquote> }
				@case 'pre': { <pre><code>{b.text}</code></pre> }
				@case 'hr': { <hr /> }
				@default: { <p>@for (const i of b.inlines; key i.key) { @switch (i.kind) { @case 'strong': { <strong>{i.text}</strong> } @case 'em': { <em>{i.text}</em> } @case 'del': { <del>{i.text}</del> } @case 'code': { <code>{i.text}</code> } @case 'link': { <a href={i.href}>{i.text}</a> } @case 'br': { <br /> } @default: { <span>{i.text}</span> } } }</p> }
			}
		}
	</div>
}
