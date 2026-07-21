import { useState, useCallback, useRef, RefObject } from "react";

export function useVideoPlayback(videoRef: RefObject<HTMLVideoElement>) {
  const [isPlaying, setIsPlaying] = useState(false);
  const isPlayingRef = useRef(false); // 打破闭包陷阱
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1.0);
  const [volume, setVolume] = useState(1.0);

  const handlePlayPause = useCallback(() => {
    if (!videoRef.current) return;
    if (isPlayingRef.current) {
      videoRef.current.pause();
      setIsPlaying(false);
      isPlayingRef.current = false;
    } else {
      videoRef.current.play().catch((err) => {
        console.warn("[VideoPlayback] 播放失败:", err);
        setIsPlaying(false);
        isPlayingRef.current = false;
      });
      setIsPlaying(true);
      isPlayingRef.current = true;
    }
  }, [videoRef]); // 不再依赖 isPlaying，引用稳定

  const handlePlay = useCallback(() => {
    if (!videoRef.current || isPlayingRef.current) return;
    videoRef.current.play().catch((err) => {
      console.warn("[VideoPlayback] 播放失败:", err);
    });
    setIsPlaying(true);
    isPlayingRef.current = true;
  }, [videoRef]);

  const handlePause = useCallback(() => {
    if (!videoRef.current || !isPlayingRef.current) return;
    videoRef.current.pause();
    setIsPlaying(false);
    isPlayingRef.current = false;
  }, [videoRef]);

  const handleSeek = useCallback(
    (time: number, onTimeUpdate?: (time: number) => void) => {
      if (videoRef.current) {
        videoRef.current.currentTime = time;
        setCurrentTime(time);
        onTimeUpdate?.(time);
      }
    },
    [videoRef],
  );

  const seekTo = useCallback(
    (time: number, onTimeUpdate?: (time: number) => void) => {
      if (videoRef.current) {
        videoRef.current.currentTime = time;
        setCurrentTime(time);
        onTimeUpdate?.(time);
      }
    },
    [videoRef],
  );

  const handleTimeUpdate = useCallback(() => {
    if (videoRef.current) {
      setCurrentTime(videoRef.current.currentTime);
    }
  }, [videoRef]);

  const handleLoaded = useCallback(() => {
    if (videoRef.current) {
      setDuration(videoRef.current.duration);
    }
  }, [videoRef]);

  const handleFullscreen = useCallback(() => {
    const videoContainer = videoRef.current?.parentElement;
    if (videoContainer) {
      if (document.fullscreenElement) {
        document.exitFullscreen();
      } else {
        videoContainer.requestFullscreen().catch((err) => {
          console.error("全屏失败:", err);
        });
      }
    }
  }, [videoRef]);

  const handlePlaybackRateChange = useCallback(
    (rate: number) => {
      setPlaybackRate(rate);
      if (videoRef.current) {
        videoRef.current.playbackRate = rate;
      }
    },
    [videoRef],
  );

  const handleVolumeChange = useCallback(
    (newVolume: number) => {
      setVolume(newVolume);
      if (videoRef.current) {
        videoRef.current.volume = newVolume;
      }
    },
    [videoRef],
  );

  return {
    playback: {
      isPlaying,
      currentTime,
      duration,
      playbackRate,
      volume,
      setIsPlaying,
      handleSeek,
      seekTo,
      handleTimeUpdate,
      handleLoaded,
      handleFullscreen,
      handlePlaybackRateChange,
      handleVolumeChange,
    },
    handlePlayPause,
    handlePlay,
    handlePause,
  };
}
