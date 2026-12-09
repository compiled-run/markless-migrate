// The layers convert keeps until the pages are written hold one copy of each text many pages build alike.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { oneCopyOf } from '../src/convert/one-copy.ts';

test('a text equal to one given before is that one; a text of the same length that differs is its own', () => {
	const oneCopy = oneCopyOf();
	const first = ['<div hidden data-mm-layer="search">', 'x'.repeat(5), '</div>'].join('');
	const again = ['<div hidden data-mm-layer="search">', 'xxxxx', '</div>'].join('');
	const like = first.replace('search', 'searcj');
	assert.equal(oneCopy(first), first);
	assert.equal(oneCopy(like), like);
	assert.equal(oneCopy(again), first);
	assert.equal(oneCopy(like.slice()), like);
	assert.equal(oneCopy(''), '');
	// Another keeper (the next convert) starts empty.
	assert.equal(oneCopyOf()(like), like);
});
