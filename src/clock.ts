import { checkSample, sampleRate } from './types.js'

/** Maps a monotonic audio clock to bounded source samples. Never reads wall time. */
export class SampleClock {
  private anchor = 0
  private origin = 0
  private played = 0
  private queued = 0
  private active = false
  private epoch = 0

  constructor(available = 0) {
    checkSample(available)
    this.queued = available
  }
  get generation(): number { return this.epoch }
  get available(): number { return this.queued }
  get playing(): boolean { return this.active }

  private rebase(time: number, sample: number): void {
    if (!Number.isFinite(time) || time<0) throw new RangeError('Invalid audio time')
    this.anchor = time
    this.origin = this.played = sample
  }
  play(time: number): void {
    if (!this.active) this.rebase(time,this.played)
    this.active = true
  }
  read(time: number): number {
    if (!Number.isFinite(time) || time<0) throw new RangeError('Invalid audio time')
    if (this.active) {
      const sample = this.origin+Math.round((time-this.anchor)*sampleRate)
      this.played = Math.min(this.queued,Math.max(this.played,sample))
    }
    return this.played
  }
  /** Pass the current audio time when queuing a contiguous packet. After starvation, pass its audible start. */
  enqueue(count: number, time: number, generation = this.epoch): boolean {
    if (generation !== this.epoch) return false
    checkSample(count)
    checkSample(this.queued+count)
    if (this.read(time) === this.queued) this.rebase(time,this.played)
    this.queued += count
    return true
  }
  /** A drained stream is silent even if the last queued phoneme was a vowel. */
  get drained(): boolean { return this.played === this.queued }
  pause(time: number): number {
    const sample = this.read(time)
    this.active = false
    return sample
  }
  seek(sample: number, time: number): void {
    checkSample(sample,this.queued)
    this.rebase(time,sample)
    this.epoch++
  }
  restart(time: number): void {
    this.seek(0,time)
    this.active = true
  }
  cancel(): void {
    this.active = false
    this.queued = 0
    this.rebase(0,0)
    this.epoch++
  }
}
