const { VIDEO_STATUS_TEXT } = require('../../utils/constants')

Component({
  properties: {
    status: {
      type: String,
      value: ''
    }
  },

  observers: {
    status(val) {
      this.setData({
        statusText: VIDEO_STATUS_TEXT[val] || val || ''
      })
    }
  }
})
