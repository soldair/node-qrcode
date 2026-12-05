const test = require('tap').test
const { execSync } = require('child_process')
const { readFileSync } = require('fs')
const { resolve } = require('path')
const { promisify, TextEncoder } = require('util')
const { runInNewContext } = require('vm')
const QRCode = require('lib/browser')

const bytes = [137, 80, 78, 71, 13, 10, 26, 10]
const blob = { arrayBuffer: () => Promise.resolve(Uint8Array.from(bytes).buffer) }

function createCanvas (output, onEncode = () => {}) {
  return {
    getContext () {
      return {
        clearRect () {},
        createImageData (width, height) {
          return { data: new Uint8ClampedArray(width * height * 4) }
        },
        putImageData () {}
      }
    },
    toBlob (callback, type, quality) {
      onEncode(type, quality)
      setImmediate(() => callback(output))
    }
  }
}

test('browser binary renderers accept Promise and callback overloads', async function (t) {
  const previousDocument = global.document
  t.teardown(() => { global.document = previousDocument })

  let encoding
  const canvas = createCanvas(blob, (type, quality) => { encoding = [type, quality] })
  global.document = { createElement: () => canvas }

  const text = 'sample text'
  const options = { type: 'image/jpeg', rendererOpts: { quality: 0.5 } }
  for (const method of ['toBlob', 'toArrayBuffer']) {
    for (const [args, expectedEncoding] of [
      [[text], ['image/png', undefined]],
      [[text, {}], ['image/png', undefined]],
      [[canvas, text], ['image/png', undefined]],
      [[canvas, text, options], ['image/jpeg', 0.5]]
    ]) {
      for (const [style, render] of [['Promise', QRCode[method]], ['callback', promisify(QRCode[method])]]) {
        encoding = undefined
        const result = await render(...args)
        const label = `${method} (${style})`
        if (method === 'toBlob') {
          t.equal(result, blob, `${label} returns the canvas blob`)
        } else {
          t.type(result, ArrayBuffer, `${label} returns an ArrayBuffer`)
          t.same(Array.from(new Uint8Array(result)), bytes, `${label} preserves the encoded bytes`)
        }
        t.same(encoding, expectedEncoding, `${label} forwards image type and quality`)
      }
    }
  }
})

test('browser binary renderers report encoding and conversion failures', async function (t) {
  const error = new Error('Cannot read blob')
  const cases = [
    ['toBlob', null, /Failed to get canvas as blob/],
    ['toArrayBuffer', null, /Failed to get canvas as blob/],
    ['toArrayBuffer', {}, /Blob\.arrayBuffer\(\) is not supported/],
    ['toArrayBuffer', { arrayBuffer () { throw error } }, /Cannot read blob/],
    ['toArrayBuffer', { arrayBuffer: () => Promise.reject(error) }, /Cannot read blob/]
  ]
  for (const [method, output, expectedError] of cases) {
    const canvas = createCanvas(output)
    await t.rejects(QRCode[method](canvas, 'sample text'), expectedError, `${method} rejects on failure`)
    await t.rejects(promisify(QRCode[method])(canvas, 'sample text'), expectedError, `${method} passes the error to the callback`)
  }
})

test('standalone browser bundle renders binary output without a regenerator runtime', async function (t) {
  const cwd = resolve(__dirname, '../..')
  execSync('npm run build', { cwd, stdio: 'pipe' })

  const context = { TextEncoder }
  runInNewContext(readFileSync(resolve(cwd, 'build/qrcode.js'), 'utf8'), context)

  const canvas = createCanvas(blob)
  const result = await context.QRCode.toArrayBuffer(canvas, 'sample text', { rendererOpts: {} })
  t.same(Array.from(new Uint8Array(result)), bytes, 'bundle Promise returns the encoded bytes')
  const callbackResult = await promisify(context.QRCode.toArrayBuffer)(canvas, 'sample text')
  t.same(Array.from(new Uint8Array(callbackResult)), bytes, 'bundle callback returns the encoded bytes without options')
  t.equal(await context.QRCode.toBlob(canvas, 'sample text'), blob, 'bundle exports toBlob')
})
