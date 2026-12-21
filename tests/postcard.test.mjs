import test from 'node:test';
import assert from 'node:assert/strict';
import {fitCardText, visibleBounds, wrapCardText} from '../js/postcard.js';

test('postcard wraps Japanese, respects explicit newlines and preserves graphemes', () => {
  const length = text => [...new Intl.Segmenter('ja').segment(text)].length;
  assert.deepEqual(wrapCardText('あけまして\n\nおめでとう😊', 3, length),
    ['あけま','して','','おめで','とう😊']);
  assert.deepEqual(wrapCardText('家族👨‍👩‍👧‍👦', 2, length), ['家族','👨‍👩‍👧‍👦']);
});

test('postcard text reduces size before ellipsizing within its allocated area', () => {
  const measure = (text, size) => text.length * size;
  assert.deepEqual(fitCardText('おめでとう', 42, 1, 12, 6, measure),
    {lines:['おめでとう'],size:8,truncated:false});
  assert.deepEqual(fitCardText('あいうえお\nかきくけこ\nさしすせそ', 25, 2, 10, 5, measure),
    {lines:['あいうえお','かきくけ…'],size:5,truncated:true});
});

test('postcard artwork bounds ignore transparent canvas and preserve surrounding pixels', () => {
  const width=80, height=80, data=new Uint8ClampedArray(width*height*4);
  assert.equal(visibleBounds({data,width,height}),null);
  data[(35*width+40)*4+3]=255;
  data[(45*width+50)*4+3]=128;
  data[3]=1;
  assert.deepEqual(visibleBounds({data,width,height}),{x:28,y:23,width:35,height:35});
});
