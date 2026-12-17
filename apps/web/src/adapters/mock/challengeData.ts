
import type { Challenge } from '@arena/shared';

/* ---------------------------------------------------------------------------------------------
 * Mock challenge fixtures. ONLY adapters/mock may import this file.
 * Public samples only: hidden tests never exist on the client.
 * ------------------------------------------------------------------------------------------- */

const cppChallenge: Challenge = {
  id: 'ch-cpp-window',
  slug: 'window-sum-debug',
  title: 'Broken window sum',
  summary:
    'Debug a multi-file C++ program that should return the best sum of k consecutive numbers.',
  difficulty: 'easy',
  maxScore: 100,
  tags: ['debugging', 'arrays', 'overflow', 'multi-file'],
  version: 2,
  runtime: {
    language: 'cpp',
    label: 'g++ 13 (C++17)',
    entryFile: 'main.cpp',
  },
  permissions: {
    canCreateFiles: false,
    canDeleteFiles: false,
    canRenameFiles: false,
  },
  description: [
    'A teammate wrote a C++ program that should return the largest sum of any k consecutive elements of an array.',
    'The program is divided into multiple files. Some functions contain bugs.',
    'Find and fix the bugs without changing the input or output format.',
  ].join('\n\n'),
  requirements: [
    'Read n and k on the first line, then n integers on the second line.',
    'Print a single integer: the maximum sum over all windows of length k.',
    'Values can be negative and as large as 10^9 in magnitude; sums must not overflow.',
    '1 <= k <= n <= 200000.',
  ],
  instructions: [
    'Start by examining main.cpp, utils.h and utils.cpp.',
    'The maximum-window calculation is implemented in utils.cpp.',
    'Use Run samples to compile and check the three public tests.',
    'Hidden tests also cover n = 1, all-negative arrays and very large values.',
    'Submit when you are confident. Your best judged submission counts.',
  ],
  files: [
    {
      path: 'main.cpp',
      language: 'cpp',
      editable: true,
      content: `#include <iostream>
#include <vector>
#include "utils.h"

using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    int n, k;
    cin >> n >> k;

    vector<int> a(n);

    for (int i = 0; i < n; i++) {
        cin >> a[i];
    }

    cout << maxWindowSum(a, k) << "\\n";

    return 0;
}
`,
    },
    {
      path: 'utils.h',
      language: 'cpp',
      editable: true,
      content: `#ifndef UTILS_H
#define UTILS_H

#include <vector>

long long maxWindowSum(const std::vector<int>& a, int k);

#endif
`,
    },
    {
      path: 'utils.cpp',
      language: 'cpp',
      editable: true,
      content: `#include "utils.h"

using namespace std;

// Returns the maximum sum of any k consecutive elements.
long long maxWindowSum(const vector<int>& a, int k) {
    int n = a.size();

    long long window = 0;

    for (int i = 0; i < k; i++) {
        window += a[i];
    }

    long long best = window;

    // BUG: loop does not process the final window.
    for (int i = k; i < n - 1; i++) {
        window += a[i] - a[i - k];

        if (window > best) {
            best = window;
        }
    }

    return best;
}
`,
    },
  ],
  samples: [
    {
      id: 's1',
      name: 'Increasing values',
      input: '5 2\n1 2 3 4 5\n',
      expectedOutput: '9',
    },
    {
      id: 's2',
      name: 'All negative',
      input: '6 3\n-1 -2 -3 -4 -5 -6\n',
      expectedOutput: '-6',
    },
    {
      id: 's3',
      name: 'Large values',
      input: '3 3\n1000000000 1000000000 1000000000\n',
      expectedOutput: '3000000000',
    },
  ],
};

const pythonChallenge: Challenge = {
  id: 'ch-py-topk',
  slug: 'top-k-words',
  title: 'Top-K words',
  summary:
    'Implement a multi-file word-frequency ranking system with deterministic tie-breaking.',
  difficulty: 'medium',
  maxScore: 150,
  tags: ['strings', 'sorting', 'hashing', 'multi-file'],
  version: 2,
  runtime: {
    language: 'python',
    label: 'CPython 3.12',
    entryFile: 'main.py',
  },
  permissions: {
    canCreateFiles: false,
    canDeleteFiles: true,
    canRenameFiles: true,
  },
  description: [
    'Given a block of text, report the K most frequent words.',
    'Words are case-insensitive. A word is a run of letters and apostrophes; every other character separates words.',
    'The program is split into multiple Python modules. Complete the missing implementations.',
  ].join('\n\n'),
  requirements: [
    'The first input line is the integer K. All remaining lines are the text.',
    'Print up to K lines formatted as word count.',
    'Order by count (highest first). Break ties alphabetically.',
    'If the text has fewer than K distinct words, print all of them.',
  ],
  instructions: [
    'Start with main.py to understand the input/output flow.',
    'Implement tokenize in word_utils.py.',
    'Implement top_k in ranking.py.',
    'You may add helper modules; they are included in every run.',
  ],
  files: [
    {
      path: 'main.py',
      language: 'python',
      editable: true,
      content: `import sys

from word_utils import tokenize
from ranking import top_k


def main():
    lines = sys.stdin.read().split("\\n")

    k = int(lines[0].strip())
    text = "\\n".join(lines[1:])

    words = tokenize(text)

    for word, count in top_k(words, k):
        print(f"{word} {count}")


if __name__ == "__main__":
    main()
`,
    },
    {
      path: 'word_utils.py',
      language: 'python',
      editable: true,
      content: `import re

WORD_PATTERN = re.compile(r"[a-z']+")


def tokenize(text: str):
    """
    Return lower-cased words in order of appearance.

    Punctuation and digits should separate words.
    """
    # TODO: Implement tokenization.
    raise NotImplementedError
`,
    },
    {
      path: 'ranking.py',
      language: 'python',
      editable: true,
      content: `from collections import Counter


def top_k(words, k: int):
    """
    Return the k most frequent (word, count) pairs.

    Sort by:
    1. Frequency descending.
    2. Word ascending alphabetically.
    """
    # TODO: Count words and sort them correctly.
    raise NotImplementedError
`,
    },
  ],
  samples: [
    {
      id: 's1',
      name: 'Basic ranking',
      input: '2\nthe cat and the hat and the bat\n',
      expectedOutput: 'the 3\nand 2',
    },
    {
      id: 's2',
      name: 'Tie-breaking',
      input: '3\nb a c b a d\n',
      expectedOutput: 'a 2\nb 2\nc 1',
    },
    {
      id: 's3',
      name: 'Case and punctuation',
      input: '1\nHello, hello! World.\n',
      expectedOutput: 'hello 2',
    },
  ],
};

const jsChallenge: Challenge = {
  id: 'ch-js-cart',
  slug: 'cart-checkout',
  title: 'Cart checkout totals',
  summary:
    'Finish the coupon logic in a multi-file Node.js checkout module.',
  difficulty: 'hard',
  maxScore: 250,
  tags: ['multi-file', 'node', 'money'],
  version: 2,
  runtime: {
    language: 'javascript',
    label: 'Node.js 20',
    entryFile: 'src/index.js',
  },
  permissions: {
    canCreateFiles: false,
    canDeleteFiles: true,
    canRenameFiles: true,
  },
  description: [
    'A checkout service reads a cart as JSON from stdin and prints the amount due.',
    'Prices are integer cents.',
    'Everything works except coupons: applyCoupon in src/discounts.js returns the subtotal untouched.',
  ].join('\n\n'),
  requirements: [
    'SAVE10 takes 10% off the subtotal, rounded to the nearest cent.',
    'FIVEOFF takes 500 cents off. A discount can never push the subtotal below zero.',
    'An unknown coupon code must throw an Error whose message is Unknown coupon: CODE.',
    'Tax (8%) applies after the discount. Keep money as integer cents until formatting.',
  ],
  instructions: [
    'Input: {"items":[{"sku":"A","price":1000,"qty":2}],"coupon":"SAVE10"}. coupon is optional.',
    'Output: the final amount formatted by formatMoney, for example $24.79.',
    'Keep the module boundaries: cart math in cart.js, pricing rules in discounts.js and tax.js.',
  ],
  files: [
    {
      path: 'package.json',
      language: 'json',
      editable: false,
      content: `{
  "name": "cart-checkout",
  "version": "1.0.0",
  "private": true,
  "main": "src/index.js",
  "scripts": {
    "start": "node src/index.js"
  }
}
`,
    },
    {
      path: 'src/index.js',
      language: 'javascript',
      editable: true,
      content: `'use strict';

const { createCart, subtotalCents } = require('./cart');
const { applyCoupon } = require('./discounts');
const { addTax } = require('./tax');
const { formatMoney } = require('./format');

function checkout(input) {
    const cart = createCart(input.items);
    const discounted = applyCoupon(subtotalCents(cart), input.coupon);

    return addTax(discounted);
}

let raw = '';

process.stdin.on('data', (chunk) => {
    raw += chunk;
});

process.stdin.on('end', () => {
    try {
        console.log(formatMoney(checkout(JSON.parse(raw))));
    } catch (err) {
        console.error(err.message);
        process.exitCode = 1;
    }
});
`,
    },
    {
      path: 'src/cart.js',
      language: 'javascript',
      editable: true,
      content: `'use strict';

/** Validates raw items and returns a normalised cart. */
function createCart(items) {
    if (!Array.isArray(items)) {
        throw new Error('items must be an array');
    }

    return items.map((item) => {
        if (!Number.isInteger(item.price) || item.price < 0) {
            throw new Error('Invalid price for ' + item.sku);
        }

        if (!Number.isInteger(item.qty) || item.qty < 1) {
            throw new Error('Invalid quantity for ' + item.sku);
        }

        return {
            sku: item.sku,
            price: item.price,
            qty: item.qty
        };
    });
}

function subtotalCents(cart) {
    return cart.reduce(
        (sum, line) => sum + line.price * line.qty,
        0
    );
}

module.exports = {
    createCart,
    subtotalCents
};
`,
    },
    {
      path: 'src/discounts.js',
      language: 'javascript',
      editable: true,
      content: `'use strict';

/** Coupon rules. Percent values are whole percentages; fixed values are cents. */
const COUPONS = {
    SAVE10: {
        type: 'percent',
        value: 10
    },
    FIVEOFF: {
        type: 'fixed',
        value: 500
    }
};

/**
 * Returns the subtotal in cents after applying the coupon.
 */
function applyCoupon(subtotal, code) {
    if (!code) {
        return subtotal;
    }

    // TODO: Look up the coupon and apply its discount.
    // TODO: Never return a negative amount.
    // TODO: Throw the required error for an unknown coupon.

    return subtotal;
}

module.exports = {
    COUPONS,
    applyCoupon
};
`,
    },
    {
      path: 'src/tax.js',
      language: 'javascript',
      editable: true,
      content: `'use strict';

const TAX_RATE = 0.08;

/** Adds sales tax to an amount in cents, rounding to the nearest cent. */
function addTax(cents, rate = TAX_RATE) {
    return Math.round(cents * (1 + rate));
}

module.exports = {
    TAX_RATE,
    addTax
};
`,
    },
    {
      path: 'src/format.js',
      language: 'javascript',
      editable: true,
      content: `'use strict';

/** Formats integer cents as a dollar string, e.g. 2479 -> "$24.79". */
function formatMoney(cents) {
    const dollars = Math.floor(cents / 100);
    const rest = String(cents % 100).padStart(2, '0');

    return '$' + dollars + '.' + rest;
}

module.exports = {
    formatMoney
};
`,
    },
  ],
  samples: [
    {
      id: 's1',
      name: 'Percent coupon',
      input: '{"items":[{"sku":"A","price":1000,"qty":2},{"sku":"B","price":550,"qty":1}],"coupon":"SAVE10"}',
      expectedOutput: '$24.79',
    },
    {
      id: 's2',
      name: 'No coupon',
      input: '{"items":[{"sku":"A","price":1000,"qty":2},{"sku":"B","price":550,"qty":1}]}',
      expectedOutput: '$27.54',
    },
    {
      id: 's3',
      name: 'Fixed coupon floors at zero',
      input: '{"items":[{"sku":"A","price":300,"qty":1}],"coupon":"FIVEOFF"}',
      expectedOutput: '$0.00',
    },
  ],
};

export const MOCK_CHALLENGES: readonly Challenge[] = [
  cppChallenge,
  pythonChallenge,
  jsChallenge,
];
