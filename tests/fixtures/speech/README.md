# Synthetic Vietnamese microphone input

These four 16 kHz mono WAVs are generated test speech. They contain no customer recordings. See [the phrases](samples.cjs). They were synthesized with `piper-tts==1.9.2`, `SynthesisConfig(noise_scale=0.0, noise_w_scale=0.0)` and the [Vietnamese VAIS-1000 Piper voice](https://huggingface.co/rhasspy/piper-voices/blob/main/vi/vi_VN/vais1000/medium/MODEL_CARD). The voice card credits the [VAIS-1000 Vietnamese speech synthesis corpus](https://ieee-dataport.org/documents/vais-1000-vietnamese-speech-synthesis-corpus) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

Both browser tests feed audio to the real microphone capture, transcription and planner pipeline. Fixed inputs isolate recognition or integration regressions. Set `NEX_DYNAMIC_TEST_VOICE=1` to generate fresh variations from the local speech worker. Short phrases and foreign names can be misheard. The app always offers text correction and a manual stop button.
