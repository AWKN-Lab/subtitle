const VIDEO_STATUS = {
  PENDING: 'pending',
  PROCESSING: 'processing',
  DONE: 'done',
  FAILED: 'failed'
}

const VIDEO_STATUS_TEXT = {
  [VIDEO_STATUS.PENDING]: '待处理',
  [VIDEO_STATUS.PROCESSING]: '处理中',
  [VIDEO_STATUS.DONE]: '已完成',
  [VIDEO_STATUS.FAILED]: '失败'
}

const SOURCE_TYPE = {
  WECHAT_VIDEO: 'wechat_video',
  MANUAL_UPLOAD: 'manual_upload'
}

const SOURCE_TYPE_TEXT = {
  [SOURCE_TYPE.WECHAT_VIDEO]: '视频号',
  [SOURCE_TYPE.MANUAL_UPLOAD]: '手动上传'
}

const PAGE_SIZE = 20

module.exports = { VIDEO_STATUS, VIDEO_STATUS_TEXT, SOURCE_TYPE, SOURCE_TYPE_TEXT, PAGE_SIZE }
