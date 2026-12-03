/* TouchPoint's in-memory bridge to the unmodified CMU Flite synthesizer. */
#include <flite.h>

extern cst_voice *register_cmu_us_slt(const char *voxdir);

static cst_voice *voice;
static cst_wave *wave;
/* One bounded coaching cue at a time, including the terminating NUL. */
static char input[512];

char *cue_input(void) { return input; }

int cue_init(void) {
    flite_init();
    voice = register_cmu_us_slt(NULL);
    return voice != NULL;
}

void cue_release(void) {
    if (wave != NULL) {
        delete_wave(wave);
        wave = NULL;
    }
}

int cue_synthesize(void) {
    cue_release();
    input[sizeof(input) - 1] = '\0';
    wave = flite_text_to_wave(input, voice);
    return wave != NULL && wave->num_channels == 1 ? wave->num_samples : 0;
}

const short *cue_samples(void) { return wave->samples; }
int cue_rate(void) { return wave->sample_rate; }
