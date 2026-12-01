import assert from 'node:assert/strict'
import { isManualNo, stripManualNo } from './headingNo.ts'

// A number followed by punctuation is always a hand-written section number.
assert.equal(stripManualNo('1. 认知重构', false), '认知重构')
assert.equal(stripManualNo('1.1. 从 AIDL 编译产物看', false), '从 AIDL 编译产物看')
assert.equal(stripManualNo('3、Chunking 的过程', false), 'Chunking 的过程')
assert.equal(stripManualNo('一、什么是Activity', false), '什么是Activity')
assert.equal(stripManualNo('十二．收尾', false), '收尾')
assert.equal(stripManualNo('2.. object 和普通类有什么不同？', false), 'object 和普通类有什么不同？')

// "1.1 title" loses the whole number once the article is known to be numbered by hand.
assert.equal(stripManualNo('1.1 从 AIDL 编译产物看 oneway', true), '从 AIDL 编译产物看 oneway')
assert.equal(stripManualNo('4.1 Chunk size', true), 'Chunk size')
assert.equal(stripManualNo('2.3.1 引用计数', true), '引用计数')

// It must never be cut in half, numbered article or not.
assert.equal(stripManualNo('1.1 从 AIDL 编译产物看 oneway', false), '1.1 从 AIDL 编译产物看 oneway')
assert.equal(stripManualNo('2.0 版本的变化', false), '2.0 版本的变化')

// Headings that merely start with a number stay as written.
assert.equal(stripManualNo('64 位地址空间', true), '64 位地址空间')
assert.equal(stripManualNo('12 布局系统的单次测量定律', true), '12 布局系统的单次测量定律')
assert.equal(stripManualNo('3D 变换', true), '3D 变换')
assert.equal(stripManualNo('1.5x 缩放', true), '1.5x 缩放')
assert.equal(stripManualNo('认知重构', true), '认知重构')

// A heading that is nothing but a number keeps it.
assert.equal(stripManualNo('1.', false), '1.')
assert.equal(stripManualNo('1.1 ', true), '1.1 ')

// When the title goes on after this text, as in "1.1 `targetSdk` 35", the number goes.
assert.equal(stripManualNo('1.1 ', true, true), '')
assert.equal(stripManualNo('1. ', false, true), '')
assert.equal(stripManualNo('1.1 ', false, true), '1.1 ')

assert.equal(isManualNo('1. 认知重构'), true)
assert.equal(isManualNo('1.1 从 AIDL'), true)
assert.equal(isManualNo('一、回归算法'), true)
assert.equal(isManualNo('64 位地址空间'), false)
assert.equal(isManualNo('认知重构'), false)

console.log('heading numbers ok')
