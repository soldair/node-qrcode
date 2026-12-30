const test = require('tap').test
const execFile = require('child_process').execFile
const path = require('path')

// Run in a child process so an uncaught asynchronous exception cannot be
// mistaken for a correctly handled callback error or promise rejection.
const setup = `
  const assert = require('assert')
  const QRCode = require('./lib/server')
  const Transform = require('stream').Transform
  const expected = new Error('PNG compression failed')
  const options = {
    rendererOpts: {
      deflateFactory: function () {
        return new Transform({
          transform: function (chunk, encoding, callback) {
            process.nextTick(function () { callback(expected) })
          }
        })
      }
    }
  }
`

const cases = {
  callback: `
    let calls = 0
    QRCode.toDataURL('sample text', options, function (err, url) {
      calls++
      assert.strictEqual(err, expected)
      assert.strictEqual(url, undefined)
    })
    process.on('exit', function () { assert.strictEqual(calls, 1) })
  `,
  promise: `
    let rejected = false
    QRCode.toDataURL('sample text', options).then(function () {
      throw new Error('Expected rejection')
    }, function (err) {
      assert.strictEqual(err, expected)
      rejected = true
    })
    process.on('exit', function () { assert.strictEqual(rejected, true) })
  `
}

Object.keys(cases).forEach(function (name) {
  test('toDataURL handles asynchronous PNG errors with a ' + name, function (t) {
    execFile(process.execPath, ['-e', setup + cases[name]], {
      cwd: path.resolve(__dirname, '../..')
    }, function (err, stdout, stderr) {
      t.error(err, 'Should exit successfully after handling the PNG error')
      t.equal(stderr, '', 'Should not throw an additional exception')
      t.end()
    })
  })
})
