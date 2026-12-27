# ASL-LEX 2.0 (bundled base data)

This directory contains the two core tabular files of **ASL-LEX 2.0**, bundled as the minimal offline phonological backbone for SignMIDI. No sign reference videos are included.

| File | Size | SHA-256 | Source |
| :--- | ---: | :--- | :--- |
| `signdata.csv` | 2,010,308 B | `080ecc3de4b307a04dd9b2c2583c22bc623a5c731ab869d6e3905d4a3540fbd3` | https://osf.io/download/9nygd/ |
| `signdataKEY.csv` | 45,508 B | `b7ff6dc0459d671f496c64784ad7ab777d0d7ca00764ecf29033f1e4651b83a6` | https://osf.io/download/ygq4v/ |

- **OSF repository**: https://osf.io/zpha4/ (see also https://asl-lex.org/download.html)
- **Contents**: 2,723 signs × 191 columns; `signdata.csv` is **latin-1** encoded (not UTF-8).
- **Column naming note**: phonological columns carry a `.2.0` suffix, e.g. `SelectedFingers.2.0`, `Flexion.2.0`, `SignType.2.0`, `Movement.2.0`, `MajorLocation.2.0`, `MinorLocation.2.0`, `Handshape.2.0`. Join key to ASL Citizen is `Code` (e.g. `A_03_054`).

## License & Attribution

The ASL-LEX database (excluding sign reference videos) is licensed under **CC BY 4.0**. Sign reference videos are © ASL-LEX.org and require the authors' permission — do not bundle them here.

If you use ASL-LEX, cite both:

1. Sevcikova Sehyr, Z., Caselli, N., Cohen-Goldberg, A. M., & Emmorey, K. (2021). The ASL-LEX 2.0 Project: A database of lexical and phonological properties for 2,723 signs in American Sign Language. *Journal of Deaf Studies and Deaf Education*. https://doi.org/10.1093/deafed/enaa038
2. Caselli, N., Sevcikova Sehyr, Z., Cohen-Goldberg, A. M., & Emmorey, K. (2017). ASL-LEX: A lexical database of American Sign Language. *Behavior Research Methods*, 49(2), 784–801. https://doi.org/10.3758/s13428-016-0742-0
