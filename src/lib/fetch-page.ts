import { lookup } from 'node:dns';
import { get as httpGet } from 'node:http';
import { get as httpsGet } from 'node:https';
import { BlockList, isIP } from 'node:net';
import { JSDOM } from 'jsdom';

import type { IncomingMessage } from 'node:http';
import type { LookupFunction } from 'node:net';

const blocked = new BlockList();
for (const cidr of [
  '0.0.0.0/8',
  '10.0.0.0/8',
  '100.64.0.0/10',
  '127.0.0.0/8',
  '169.254.0.0/16',
  '172.16.0.0/12',
  '192.0.0.0/24',
  '192.0.2.0/24',
  '192.88.99.0/24',
  '192.168.0.0/16',
  '198.18.0.0/15',
  '198.51.100.0/24',
  '203.0.113.0/24',
  '224.0.0.0/3'
]) {
  const [address, prefix] = cidr.split('/');
  blocked.addSubnet(address, Number(prefix));
}
const globalV6 = new BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');
blocked.addSubnet('2001::', 23, 'ipv6');
blocked.addSubnet('2001:db8::', 32, 'ipv6');
blocked.addSubnet('2002::', 16, 'ipv6');
blocked.addSubnet('3fff::', 20, 'ipv6');

// Validate the actual socket destination without a second DNS lookup.
const publicLookup: LookupFunction = (hostname, _options, callback) => {
  lookup(hostname, { all: true }, (error, addresses) => {
    if (error) return callback(error, '', 0);
    const first = addresses[0];
    if (
      !first ||
      addresses.some(({ address, family }) =>
        family === 4
          ? blocked.check(address)
          : !globalV6.check(address, 'ipv6') || blocked.check(address, 'ipv6')
      )
    )
      return callback(new Error('Non-public destination'), '', 0);
    callback(null, first.address, first.family);
  });
};

function requestPage(url: URL, signal: AbortSignal) {
  // Literal addresses bypass Node's lookup hook. Reject them on redirects too.
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.port ||
    isIP(url.hostname) ||
    url.hostname.startsWith('[')
  ) {
    throw new Error('Invalid destination');
  }

  const get = url.protocol === 'https:' ? httpsGet : httpGet;
  return new Promise<IncomingMessage>((resolve, reject) => {
    const options = {
      signal,
      agent: false as const,
      lookup: publicLookup,
      autoSelectFamily: false
    };
    get(url, options, resolve).on('error', reject);
  });
}

export async function fetchPage(source: string) {
  let url = new URL(source);
  const signal = AbortSignal.timeout(15000);
  for (let hop = 0; hop <= 5; hop++) {
    const response = await requestPage(url, signal);
    try {
      const { statusCode, headers } = response;
      if (
        headers.location &&
        [301, 302, 303, 307, 308].includes(statusCode ?? 0)
      ) {
        url = new URL(headers.location, url);
        continue;
      }
      if (!statusCode || statusCode < 200 || statusCode >= 300)
        throw new Error('Fetch failed');
      if (
        headers['content-type']?.split(';')[0]?.trim().toLowerCase() !==
        'text/html'
      )
        return null;

      let size = 0;
      const chunks: Buffer[] = [];
      for await (const chunk of response) {
        const bytes = chunk as Buffer;
        size += bytes.length;
        if (size > 5 * 1024 * 1024) throw new Error('Page too large');
        chunks.push(bytes);
      }

      const dom = new JSDOM(Buffer.concat(chunks), {
        contentType: headers['content-type']
      });
      try {
        const { document } = dom.window;
        document
          .querySelectorAll('script,style,noscript,template')
          .forEach((node) => node.remove());
        const text = document.body.textContent?.trim();
        if (!text) throw new Error('Empty page');
        return {
          title: document.title || 'Untitled',
          html: document.body.innerHTML
        };
      } finally {
        dom.window.close();
      }
    } finally {
      response.destroy();
    }
  }
  throw new Error('Too many redirects');
}
