//
//  PitchClassFilter.js
//  An openDAW Spielwerk script working with the key track.
//  Created by Joerg Garbers on 16.12.26.
//
// A note filter that passes notes matching the selected pitch classes.
// Use case 1: Filter out dissonant notes.
// Use case 2: Use a composite track with multiple filter-instrument chains to make notes with different pitch class sound differently.
// You can even try something like the Tonkreisel app: play different solfege syllables (each syllable one sampler instrument).
//
// @label Pitch Class Filter
// @no-pass

// pc0 is the root of the current key, pc1 is one semitone above it, and so on.
// @param pc0 true
// @param pc1 true
// @param pc2 true
// @param pc3 true
// @param pc4 true
// @param pc5 true
// @param pc6 true
// @param pc7 true
// @param pc8 true
// @param pc9 true
// @param pc10 true
// @param pc11 true

class Processor {
    enabled = new Array(12).fill(true)

    paramChanged(label, value) {
        const match = /^pc(\d+)$/.exec(label)
        if (match !== null) {
            this.enabled[Number(match[1])] = value === 1
        }
    }

    * process(block, events) {
        for (const event of events) {
            // Only note-ons are yielded, each one carries its own duration.
            if (!event.gate) continue

            // Ask per note, so a key change inside a block is respected.
            // Add 1, so that key changes at the same time as events are used.
            const key = this.keyAt(event.position + 1)
            const pitchClass = (event.pitch - key.root + 12) % 12

            if (this.enabled[pitchClass]) {
                yield event
            }
        }
    }
}
