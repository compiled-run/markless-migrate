import { computed, element, state } from '@markless/core';
import sprite from '../assets/sprite.svg?url';
import { StatusButton } from './forms.tsrx';
import { focusFirstInvalid, hasErrors, revalidate, send, spinLater, validate, type FieldErrors } from '../lib/forms.ts';
import { imgSet, noteImgSrc } from '../lib/img.ts';
import { imageRows, type ImageRow } from '../lib/note-images.ts';
import { NoteEditorSchema } from '../lib/schemas.ts';
import { buttonClass, inputClass, labelClass, textareaClass } from '../lib/ui.ts';

type EditorNote = {
	readonly id: string;
	readonly title: string;
	readonly content: string;
	readonly images: ReadonlyArray<{ readonly id: string; readonly altText: string | null; readonly objectKey: string }>;
};

const toolbarClass =
	'absolute bottom-3 inset-x-3 flex items-center gap-2 rounded-lg bg-muted/80 p-4 pl-5 shadow-xl shadow-accent backdrop-blur-xs md:gap-4 md:pl-7 justify-end';
const fieldError = (id: string) => `${id}-error`;

/**
 * The original's NoteEditor (app/routes/users/$username/notes/+shared/note-editor.tsx): title, content and the image
 * list (add, remove, alt text; a chosen file shows as a preview, but uploading it is out of this port's scope), with a
 * Reset and a Submit button in the floating toolbar.
 */
export function NoteEditor({ note, action }: { readonly note: EditorNote | null; readonly action: string }) @{
	let images = state<ImageRow[]>(imageRows(note, 0));
	const rows = computed(() => images.map((image, index) => ({ key: image.key, stored: image.stored, position: String(index) })));
	let nextKey = state(note?.images.length || 1);
	let errors = state<FieldErrors>({});
	let status = state<'idle' | 'sending' | 'pending'>('idle');
	let title = state(note?.title ?? '');
	let content = state(note?.content ?? '');
	const editor = element<HTMLFormElement>();

	<div class="absolute inset-0">
		<form
			el={editor}
			class="flex h-full flex-col gap-y-4 overflow-x-hidden overflow-y-auto px-10 pt-12 pb-28"
			id="note-editor"
			novalidate
			action={action}
			enctype="multipart/form-data"
			method="post"
			onFocusOut={(event) => {
				const next = revalidate(event, NoteEditorSchema, errors);
				if (next) errors = next;
			}}
			onSubmit={async (event) => {
				event.preventDefault();
				editor.setAttribute('data-submitted', 'true');
				const found = validate(editor, NoteEditorSchema);
				errors = found;
				if (hasErrors(found)) {
					focusFirstInvalid(editor, found);
					return;
				}
				status = 'sending';
				const calledOff = spinLater(() => (status = 'pending'));
				try {
					const result = await send(editor, event.submitter);
					if (result) {
						errors = result;
						focusFirstInvalid(editor, result);
					}
				} finally {
					calledOff();
					status = 'idle';
				}
			}}
		>
			<button type="submit" class="hidden"></button>
			@if (note) {
				<input type="hidden" name="id" value={note.id} />
			}
			<div class="flex flex-col gap-1">
				<div>
					<label data-slot="label" class={labelClass()} for="note-editor-title">Title</label>
					<input
						data-slot="input"
						type="text"
						class={inputClass()}
						id="note-editor-title"
						aria-invalid={errors.title?.length ? 'true' : undefined}
						aria-describedby={errors.title?.length ? fieldError('note-editor-title') : undefined}
						autofocus
						required
						form="note-editor"
						minlength="1"
						maxlength="100"
						name="title"
						value={title}
						onInput={(event) => (title = (event.target as HTMLInputElement).value)}
					/>
					<div class="min-h-[32px] px-4 pt-1 pb-3">
						@if (errors.title?.length) {
							<ul id="note-editor-title-error" class="flex flex-col gap-1">
								@for (const error of errors.title ?? []; key error) {
									<li class="text-foreground-destructive text-[10px]">{error}</li>
								}
							</ul>
						}
					</div>
				</div>
				<div>
					<label data-slot="label" class={labelClass()} for="note-editor-content">Content</label>
					<textarea
						class={textareaClass()}
						id="note-editor-content"
						aria-invalid={errors.content?.length ? 'true' : undefined}
						aria-describedby={errors.content?.length ? fieldError('note-editor-content') : undefined}
						required
						name="content"
						form="note-editor"
						minlength="1"
						maxlength="10000"
						value={content}
						onInput={(event) => (content = (event.target as HTMLTextAreaElement).value)}
					></textarea>
					<div class="min-h-[32px] px-4 pt-1 pb-3">
						@if (errors.content?.length) {
							<ul id="note-editor-content-error" class="flex flex-col gap-1">
								@for (const error of errors.content ?? []; key error) {
									<li class="text-foreground-destructive text-[10px]">{error}</li>
								}
							</ul>
						}
					</div>
				</div>
				<div>
					<label data-slot="label" class={labelClass()}>Images</label>
					<ul class="flex flex-col gap-4">
						@for (const image of rows; key image.key) {
							<ImageChooser
								rowKey={image.key}
								stored={image.stored}
								position={image.position}
								onRemove={(key: number) => (images = images.filter((row) => row.key !== key))}
							/>
						}
					</ul>
				</div>
				<button
					data-slot="button"
					class={buttonClass(undefined, undefined, 'mt-3')}
					value={JSON.stringify({ type: 'insert', payload: { name: 'images' } })}
					form="note-editor"
					formnovalidate
					name="__intent__"
					onClick={(event) => {
						event.preventDefault();
						images = [...images, { key: nextKey, stored: { id: '', objectKey: '', altText: '' } }];
						nextKey = nextKey + 1;
					}}
				>
					<span aria-hidden="true">
						<span class="inline-flex items-center gap-1.5">
							<svg class="size-[1em] inline self-center">
								<use href={`${sprite}#plus`} />
							</svg>
							Image
						</span>
					</span>
					{' '}
					<span class="sr-only">Add image</span>
				</button>
			</div>
			@if (errors.form?.length) {
				<ul id="note-editor-form-error" class="flex flex-col gap-1">
					@for (const error of errors.form ?? []; key error) {
						<li class="text-foreground-destructive text-[10px]">{error}</li>
					}
				</ul>
			}
		</form>
		<div class={toolbarClass}>
			<button
				data-slot="button"
				class={buttonClass('destructive', undefined)}
				value={JSON.stringify({ type: 'reset', payload: {} })}
				form="note-editor"
				formnovalidate
				name="__intent__"
				onClick={(event) => {
					event.preventDefault();
					// Rows of their own again: what was typed or chosen in the old ones goes with them.
					images = imageRows(note, nextKey);
					nextKey = nextKey + (note?.images.length || 1);
					title = note?.title ?? '';
					content = note?.content ?? '';
					errors = {};
					editor?.removeAttribute('data-submitted');
				}}
			>
				Reset
			</button>
			<StatusButton form="note-editor" type="submit" status={status} disables label="Submit" />
		</div>
	</div>
}

/**
 * One image of the list (the original's ImageChooser), with its remove button. The row's stored image never
 * changes; its preview and alt text are its own state; the names that carry its position come in as plain strings.
 */
function ImageChooser({ rowKey, stored, position, onRemove }: {
	readonly rowKey: number;
	readonly stored: { readonly id: string; readonly objectKey: string; readonly altText: string };
	readonly position: string;
	readonly onRemove: (key: number) => void;
}) @{
	let preview = state('');
	let altText = state(stored.altText);
	const picture = stored.objectKey ? imgSet(noteImgSrc(stored.objectKey), 512, 512) : null;
	const labelClass2 = stored.id
		? 'group absolute size-32 rounded-lg'
		: 'group absolute size-32 rounded-lg cursor-pointer focus-within:ring-2';
	const emptyLabelClass = 'group absolute size-32 rounded-lg bg-accent opacity-40 focus-within:opacity-100 hover:opacity-100 cursor-pointer focus-within:ring-2';

	<li class="border-muted-foreground relative border-b-2">
		<button
			class="text-foreground-destructive absolute top-0 right-0"
			value={`{"type":"remove","payload":{"name":"images","index":${position}}}`}
			form="note-editor"
			formnovalidate
			name="__intent__"
			onClick={(event) => {
				event.preventDefault();
				onRemove(rowKey);
			}}
		>
			<span aria-hidden="true">
				<svg class="size-[1em] inline self-center">
					<use href={`${sprite}#cross-1`} />
				</svg>
			</span>
			{' '}
			<span class="sr-only">Remove image {Number(position) + 1}</span>
		</button>
		<fieldset id={`note-editor-images[${position}]`} name={`images[${position}]`} form="note-editor">
			<div class="flex gap-3">
				<div class="w-32">
					<div class="relative size-32">
						<label for={`note-editor-images[${position}].file`} class={preview || picture ? labelClass2 : emptyLabelClass}>
							@if (picture) {
								@if (preview) {
									<div class="relative">
										<img src={preview} alt={altText} class="size-32 rounded-lg object-cover" />
									</div>
								} @else {
									<div class="relative">
										<picture>
											<source width="512" height="512" srcset={picture.sources[0]!.srcset} sizes="512px" type="image/avif" />
											<source width="512" height="512" srcset={picture.sources[1]!.srcset} sizes="512px" type="image/webp" />
											<img
												width="512"
												height="512"
												loading="lazy"
												decoding="async"
												fetchpriority="low"
												src={picture.src}
												alt={altText}
												class="size-32 rounded-lg object-cover"
												style="background-repeat:no-repeat"
											/>
										</picture>
									</div>
								}
							} @else {
								@if (preview) {
									<div class="relative">
										<img src={preview} alt={altText} class="size-32 rounded-lg object-cover" />
										<div class="bg-secondary text-secondary-foreground pointer-events-none absolute -top-0.5 -right-0.5 rotate-12 rounded-sm px-2 py-1 text-xs shadow-md">new</div>
									</div>
								} @else {
									<div class="border-muted-foreground text-muted-foreground flex size-32 items-center justify-center rounded-lg border text-4xl">
										<svg class="size-[1em] inline self-center">
											<use href={`${sprite}#plus`} />
										</svg>
									</div>
								}
							}
							@if (stored.id) {
								<input id={`note-editor-images[${position}].id`} form="note-editor" type="hidden" name={`images[${position}].id`} value={stored.id} />
							}
							<input
								aria-label="Image"
								class="absolute top-0 left-0 z-0 size-32 cursor-pointer opacity-0"
								accept="image/*"
								id={`note-editor-images[${position}].file`}
								form="note-editor"
								type="file"
								name={`images[${position}].file`}
								onChange={(event) => {
									const file = (event.target as HTMLInputElement).files?.[0];
									if (!file) {
										preview = '';
										return;
									}
									const reader = new FileReader();
									reader.onloadend = () => {
										preview = String(reader.result);
									};
									reader.readAsDataURL(file);
								}}
							/>
						</label>
					</div>
					<div class="min-h-[32px] px-4 pt-1 pb-3"></div>
				</div>
				<div class="flex-1">
					<label data-slot="label" class={labelClass()} for={`note-editor-images[${position}].altText`}>Alt Text</label>
					<textarea
						class={textareaClass()}
						id={`note-editor-images[${position}].altText`}
						name={`images[${position}].altText`}
						form="note-editor"
						value={altText}
						onInput={(event) => (altText = (event.target as HTMLTextAreaElement).value)}
					></textarea>
					<div class="min-h-[32px] px-4 pt-1 pb-3"></div>
				</div>
			</div>
			<div class="min-h-[32px] px-4 pt-1 pb-3"></div>
		</fieldset>
	</li>
}
