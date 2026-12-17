//
//  KeyToTonkreisel.js
//  An openDAW Spielwerk script working with the key track.
//  Created by Joerg Garbers on 14.11.26.
//
// Works for diatonic scale annotations (Major/Ionian, Natural Minor/Aeolian, Dorian, Phrygian, Lydian, Mixolydian, Locrian) and pentatonic scales.
// Sends key change notes (in pitch range 12-35) that are understood by the Tonkreisel app.
// And sends the root and the root (Do) of an equivalent major scale (in pitch range 48-59) with adjustable delay.
// Put this effect last in a chain of MIDI effects, e.g. after a chord-track-generated Arpeggio.
// Use together with a MIDIOutput device with an adjustable channel.
// In the Tonkreisel app go to channel settings, activate "Interprete Notes < 36" globally and on the chosen channel.

// @label Key to Tonkreisel
// @param snap false
// @param volume 0.01
// @param duration 960 0 1920 int
// @group Root
// @param rootPlay false
// @param rootVolume 0.5
// @param rootDelay 960 0 1920 int
// @group Do
// @param doPlay false
// @param doVolume 0.5
// @param doDelay 1920 0 1920 int

class Processor {
    // Parameters:
    /// Determines the temporal position at which controls and notes are sent.
    /// Does not make much difference.
    snap = false;
    /// Determines the velocity of the control notes (pitch 12-35).
    controlVolume = 0.01;
    /// Duration of both the control notes and the root and do notes.
    duration = 960;
    /// Determines if a root note is played.
    rootPlay = false;
    /// Sets the delay of the root note relative to the key change position.
    rootDelay = 960;
    /// Sets the volume of the root note.
    rootVolume = 0.5;
    /// Determines if a Do note is played.
    playDo = false;
    /// Sets the delay of the Do note relative to the key change position.
    doDelay = 1920;
    /// Sets the volume of the Do note.
    doVolume = 0.5;

    // Memory
    #lastRoot = null;
    #lastSteps = null;

    #lastSentRoot = null;
    #lastSentMajorIndex = null;

    paramChanged(name, value) {
        if (name === "snap") this.snap = value;
        if (name === "volume") this.controlVolume = value;
        if (name === "duration") this.duration = value;
        if (name === "rootPlay") this.rootPlay = value;
        if (name === "rootVolume") this.rootVolume = value;
        if (name === "rootDelay") this.rootDelay = value;
        if (name === "doPlay") this.doPlay = value;
        if (name === "doVolume") this.doVolume = value;
        if (name === "doDelay") this.doDelay = value;
    }

    reset() {
        this.#lastRoot = null;
        this.#lastSteps = null;
        this.#lastSentRoot = null;
        this.#lastSentMajorIndex = null;
    }

    /// If given is a diatonic scale (major = ionian, natural minor = aeolian, dorian, ...), finds the index in scale, from which the scale is the equivalent major scale.
    detectMajorIndex(given) {
        if (given == null) {
            return null;
        }
        // Check for pentatonic scales.
        if (given.length == 5) {
            if (this.arraysEqual(given, [0, 2, 4, 7, 9])) {
                // Pentatonic Major, map to Ionian scale.
                return 0;
            }
            if (this.arraysEqual(given, [0, 3, 5, 7, 10])) {
                // Pentatonic Minor, map to Aeolian (0, 2, 3, 5, 7, 8, 10).
                return 1; // Start from 3 => a pentatonic major.
            }
            return null;
        }
        // Check for diatonic scales.
        if (given.length != 7) {
            return null;
        }
        let pattern = [given[1]-given[0], given[2]-given[1], given[3]-given[2], given[4]-given[3], given[5]-given[4], given[6]-given[5], 12-given[6]];
        let major = [2, 2, 1, 2, 2, 2, 1];
        for (let start = 0; start < 7; start++) {
            let ok = true;
            for (let index = 0; index < 7; index++) {
                if (pattern[(start+index)%7] != major[index]) {
                    ok = false;
                    break;
                }
            }
            if (ok) {
                return start;
            }
        }
        return null;
    }

    /// Helper method.
    arraysEqual(a, b) {
        if (a === b) return true;
        if (a == null || b == null) return false;
        if (a.length !== b.length) return false;

        for (let i = 0; i < a.length; ++i) {
            if (a[i] !== b[i]) return false;
        }
        return true;
    }

    * process(block, events) {
        const timeInterval = 960;
        let positions = [];
        if (this.snap) {
            // Find all beats in (block.from ..< block.to).
            let beat = Math.ceil(block.from/timeInterval) * timeInterval;
            while (beat < block.to) {
                positions.push(beat);
                beat += timeInterval;
            }
        } else {
            positions.push(block.from);
        }
        // Process positions:
        for (const position of positions) {
            const dur = Math.max(timeInterval/4, this.duration); // at least a sixteenth note
            const key = this.keyAt(position);
            if (key != null) {
                const root = key.root;
                const steps = key.steps;
                // Only continue, if key changed.
                if (root != this.#lastRoot || !this.arraysEqual(this.#lastSteps, steps)) {
                    const majorIndex = this.detectMajorIndex(steps);
                    // Only yield, if diatonic scale and different from last sent.
                    if (majorIndex != null && (this.#lastSentMajorIndex != majorIndex || this.#lastSentRoot != root)) {
                        this.#lastSentMajorIndex = majorIndex;
                        this.#lastSentRoot = root;
                        // Send root of equivalent major scale between 24 and 35.
                        const majorPitch = (root + steps[majorIndex]) % 12 + 24;
                        // Send root of key between 12 and 23.
                        const bassPitch = root % 12 + 12;
                        // Send majorPitch first, then bassPitch, then rootPitch.
                        if (this.controlVolume > 0) {
                            yield { position: position, duration: dur, pitch: majorPitch, velocity: this.controlVolume, cent: 0};
                            yield { position: position, duration: dur, pitch: bassPitch, velocity: this.controlVolume, cent: 0};
                        }
                        // Play root and do shortly (delay parameters) after key change.
                        let playRoot = this.rootPlay && this.rootVolume > 0;
                        let playDo = this.doPlay && this.doVolume > 0;
                        if (playRoot || playDo) {
                            const rootPitch = root + 48;
                            const doPitch = (majorPitch % 12) + 48;
                            const rootDelay = this.rootDelay;
                            const doDelay = this.doDelay;
                            if (rootPitch == doPitch) {
                                yield { position: position + Math.min(rootDelay, doDelay), duration: dur, pitch: rootPitch, velocity: Math.max(this.rootVolume, this.doVolume), cent: 0};
                            } else {
                                if (playRoot) {
                                    yield { position: position + rootDelay, duration: dur, pitch: rootPitch, velocity: this.rootVolume, cent: 0};
                                }
                                if (playDo) {
                                    yield { position: position + doDelay, duration: dur, pitch: doPitch, velocity: this.doVolume, cent: 0};
                                }
                            }
                        }
                    }
                    // Store current key.
                    this.#lastRoot = root;
                    this.#lastSteps = steps.slice();
                }
            }
        }
    }
}
