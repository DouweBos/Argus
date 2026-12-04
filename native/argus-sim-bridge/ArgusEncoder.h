#ifndef ARGUS_ENCODER_H
#define ARGUS_ENCODER_H

#include <stdbool.h>
#include <stdint.h>
#include <CoreVideo/CoreVideo.h>

/// Receives one encoded access unit as H.264 Annex B (SPS/PPS before keyframes).
typedef void (*SHEncodedCallback)(const uint8_t *data, uintptr_t len);

/// Route the local (uncapped, quality-VBR) stream to `callback`; NULL stops it.
void SHEncoderSetLocalCallback(SHEncodedCallback callback);

/// Encode one captured framebuffer into every active stream, from the capture
/// queue; `width`/`height` are the source surface dims. Returns the ns until a
/// stream whose fps cap skipped this frame wants another one, or 0.
uint64_t SHEncoderEncode(CVPixelBufferRef pixelBuffer, int32_t width, int32_t height);

/// Ask the capture pump for a frame now, even if the screen hasn't changed
/// (defined in ArgusCapture.m).
void SHCaptureWantFrame(void);

/// Tear down every compression session and stop both streams (capture ended).
void SHEncoderStopAll(void);

/// Force the next local frame to be a keyframe (a new local client connected).
void SHRequestKeyframe(void);

/// Start the bitrate-capped stream for remote viewers. Idempotent: a running
/// stream just takes the new parameters. `maxDim` caps the longest encoded side
/// and `fps` (1..30) caps its frame rate.
void SHStartRemoteStream(SHEncodedCallback callback, int32_t bitrate,
                         int32_t maxDim, int32_t fps);

/// Retarget the remote stream live. A new `maxDim` rebuilds the session, which
/// starts on a keyframe carrying the new SPS/PPS.
void SHSetRemoteStreamParams(int32_t bitrate, int32_t maxDim, int32_t fps);

/// Stop encoding the remote stream; the local stream is unaffected.
void SHStopRemoteStream(void);

/// Force the next remote frame to be a keyframe.
void SHRequestRemoteKeyframe(void);

#endif
