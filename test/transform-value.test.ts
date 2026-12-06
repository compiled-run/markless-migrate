import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sameMotion } from '../src/check/state-probe.ts';
import type { PageMotion } from '../src/check/state-page.ts';
import { canonicalTransform } from '../src/check/transform-value.ts';

test('one transform written with other functions reads alike, and a different one does not', () => {
	const rest = canonicalTransform('none');
	for (const v of ['translate(0px)', 'translate3d(0px, 0px, 0px)', 'translateX(0)', 'matrix(1, 0, 0, 1, 0, 0)', 'scale(1) rotate(0deg)']) assert.equal(canonicalTransform(v), rest, v);
	assert.equal(canonicalTransform('translate3d(100%, 0px, 0px)'), canonicalTransform('translateX(100%)'));
	assert.equal(canonicalTransform('rotate(90deg)'), canonicalTransform('rotate(0.25turn)'));
	assert.equal(canonicalTransform('translate(10px, 20px) scale(2)'), canonicalTransform('matrix(2, 0, 0, 2, 10, 20)'));
	assert.notEqual(canonicalTransform('translate3d(0px, 100%, 0px)'), canonicalTransform('translate3d(0px, 100px, 0px)'));
	assert.notEqual(canonicalTransform('translateX(100%)'), rest);
	assert.equal(canonicalTransform('perspective(10px) translateX(1px)'), 'perspective(10px) translateX(1px)', 'left as written when not resolved');
});

const sheet = (end: string): PageMotion => ({ kind: 'animation', subject: 'dialog', properties: ['transform'], duration: 500, delay: 0, easing: 'cubic-bezier(0.32, 0.72, 0, 1)', iterations: 1, direction: 'normal', keyframes: ['0 transform=translate3d(100%, 0px, 0px)', `1 transform=${end}`] });

test('a sheet sliding in compares its keyframes by the transform they are, not their text', () => {
	assert.equal(sameMotion([sheet('translate3d(0px, 0px, 0px)')], [sheet('translate(0px)')]), true);
	assert.equal(sameMotion([sheet('translate3d(0px, 0px, 0px)')], [sheet('translate(0px, 50%)')]), false);
});
