const Utils = require('./utils')

function getColorAttrib (color, attrib) {
  const alpha = color.a / 255
  const str = attrib + '="' + color.hex + '"'

  return alpha < 1
    ? str + ' ' + attrib + '-opacity="' + alpha.toFixed(2).slice(1) + '"'
    : str
}

function svgCmd (cmd, x, y) {
  let str = cmd + x
  if (typeof y !== 'undefined') str += ' ' + y

  return str
}

function qrToPath (data, size, margin) {
  let path = ''
  let moveBy = 0
  let newRow = false
  let lineLength = 0

  for (let i = 0; i < data.length; i++) {
    const col = Math.floor(i % size)
    const row = Math.floor(i / size)

    if (!col && !newRow) newRow = true

    if (data[i]) {
      lineLength++

      if (!(i > 0 && col > 0 && data[i - 1])) {
        path += newRow
          ? svgCmd('M', col + margin, 0.5 + row + margin)
          : svgCmd('m', moveBy, 0)

        moveBy = 0
        newRow = false
      }

      if (!(col + 1 < size && data[i + 1])) {
        path += svgCmd('h', lineLength)
        lineLength = 0
      }
    } else {
      moveBy++
    }
  }

  return path
}

function qrToFillPath (data, size, margin) {
  // At each grid vertex store the outgoing edges, clockwise around dark
  // modules. Neighbours share no edge in the path, even across rows.
  const stride = size + 1
  const edges = new Uint8Array(stride * stride)
  const steps = [1, stride, -1, -stride] // right, down, left, up
  for (let i = 0; i < size * size; i++) {
    if (!data[i]) continue
    const col = i % size
    const topLeft = i + Math.floor(i / size)
    if (i < size || !data[i - size]) edges[topLeft] |= 1
    if (col === size - 1 || !data[i + 1]) edges[topLeft + 1] |= 2
    if (i + size >= size * size || !data[i + size]) edges[topLeft + stride + 1] |= 4
    if (!col || !data[i - 1]) edges[topLeft + stride] |= 8
  }

  // Follow each outline once. Holes run in the opposite direction to
  // their surrounding outline, so the default nonzero fill rule applies.
  let path = ''
  for (let start = 0; start < edges.length; start++) {
    if (!edges[start]) continue

    path += 'M' + (start % stride + margin) + ' ' + (Math.floor(start / stride) + margin)
    let vertex = start
    let dir = 0
    do {
      // At a corner shared by diagonal modules prefer a right turn,
      // keeping the two outlines separate.
      while (!(edges[vertex] & (1 << dir))) dir = (dir + 1) % 4
      let length = 0
      do {
        edges[vertex] ^= 1 << dir
        vertex += steps[dir]
        length++
      } while (edges[vertex] & (1 << dir))

      if (vertex !== start) {
        path += (dir % 2 ? 'v' : 'h') + (dir < 2 ? length : -length)
      }
      dir = (dir + 1) % 4
    } while (vertex !== start)
    path += 'z'
  }
  return path
}

exports.render = function render (qrData, options, cb) {
  const opts = Utils.getOptions(options)
  const size = qrData.modules.size
  const data = qrData.modules.data
  const qrcodesize = size + opts.margin * 2

  const bg = !opts.color.light.a
    ? ''
    : '<path ' + getColorAttrib(opts.color.light, 'fill') +
      ' d="M0 0h' + qrcodesize + 'v' + qrcodesize + 'H0z"/>'

  const fill = opts.rendererOpts.fillPath
  const pathData = fill
    ? qrToFillPath(data, size, Number(opts.margin))
    : qrToPath(data, size, opts.margin)

  const path =
    '<path ' + getColorAttrib(opts.color.dark, fill ? 'fill' : 'stroke') +
    ' d="' + pathData + '"/>'

  const viewBox = 'viewBox="' + '0 0 ' + qrcodesize + ' ' + qrcodesize + '"'

  const width = !opts.width ? '' : 'width="' + opts.width + '" height="' + opts.width + '" '

  const svgTag = '<svg xmlns="http://www.w3.org/2000/svg" ' + width + viewBox + ' shape-rendering="crispEdges">' + bg + path + '</svg>\n'

  if (typeof cb === 'function') {
    cb(null, svgTag)
  }

  return svgTag
}
