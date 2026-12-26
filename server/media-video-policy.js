function isEfficientBrowserVideo(metadata) {
  const streams = Array.isArray(metadata?.streams) ? metadata.streams : [];
  const video = streams.find((stream) => stream.codec_type === 'video');
  const audio = streams.find((stream) => stream.codec_type === 'audio');
  const bitrate = Number(metadata?.format?.bit_rate || video?.bit_rate);

  return video?.codec_name === 'h264'
    && video.pix_fmt === 'yuv420p'
    && Number(video.width) > 0
    && Number(video.width) <= 1280
    && Number(video.height) > 0
    && bitrate > 0
    && bitrate <= 2800000
    && (!audio || audio.codec_name === 'aac');
}

module.exports = { isEfficientBrowserVideo };
