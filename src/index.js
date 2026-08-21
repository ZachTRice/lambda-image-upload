'use strict'

module.exports = {
  ...require('./parse-multipart'),
  ...require('./process-image'),
  ...require('./upload')
}
