# Man Cave disco audio

The 16-second disco loop was composed and synthesized for this project. It uses
no third-party recording, samples, music service, or licensed sound library, so
no third-party attribution or payment is required. The source is
`scripts/render-disco-loop.mjs`; render with Node, then encode with FFmpeg
(`-codec:a libmp3lame -b:a 64k`).

The browser fetches the MP3 only when disco mode is active, room audio is
unmuted, and Web Audio is running after a user gesture. The existing room volume
and mute controls also control the music. Reset, leaving Explore, or hiding the
page stops playback.
