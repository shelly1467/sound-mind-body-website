"""Notify IndexNow of changes between two deployed versions of the static site."""

import argparse
import json
import re
import subprocess
import sys
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen
from xml.etree import ElementTree


HOST = "soundmindanbody.com"
KEY_FILE = "51119d0b14d98a55f6afadc0b3447cd6.txt"
KEY_URL = f"https://{HOST}/{KEY_FILE}"
ENDPOINT = "https://api.indexnow.org/indexnow"


def git(*args):
    return subprocess.check_output(["git", *args])


def resolve_commit(value):
    if not re.fullmatch(r"[0-9a-fA-F]{7,40}", value):
        raise ValueError("Deployment revisions must be Git commit SHAs.")
    return git("rev-parse", "--verify", f"{value}^{{commit}}").decode().strip()


def sitemap_pages(xml):
    pages = {}
    for location in ElementTree.fromstring(xml).findall("{*}url/{*}loc"):
        url = (location.text or "").strip()
        parsed = urlsplit(url)
        if (parsed.scheme != "https" or parsed.netloc != HOST or parsed.query
                or parsed.fragment or not re.fullmatch(r"/(?:[a-z0-9-]+/)*", parsed.path)):
            raise ValueError(f"Unexpected canonical sitemap URL: {url}")
        pages[url] = parsed.path.lstrip("/") + "index.html"
    if not pages:
        raise ValueError("The sitemap contains no canonical pages.")
    return pages


def deploy_changes(before, after):
    previous = sitemap_pages(git("show", f"{before}:sitemap.xml"))
    current = sitemap_pages(git("show", f"{after}:sitemap.xml"))
    paths = set(git("diff", "--name-only", "-z", before, after, "--").decode().split("\0"))
    updated = {url: path for url, path in current.items() if url not in previous or path in paths}
    removed = sorted(previous.keys() - current.keys())
    return updated, removed


def normalized_html(content):
    return content.replace(b"\r\n", b"\n")


def confirm_production(after, updated, removed):
    key = git("show", f"{after}:{KEY_FILE}").decode().strip()
    if KEY_FILE != key + ".txt":
        raise ValueError("The IndexNow file name and key do not match.")
    with urlopen(KEY_URL, timeout=12) as response:
        if response.url != KEY_URL or response.status != 200 or response.read().decode().strip() != key:
            raise ValueError("The production IndexNow key is missing or differs from the deployed revision.")

    for url, path in updated.items():
        expected = git("show", f"{after}:{path}")
        with urlopen(url, timeout=12) as response:
            if (response.url != url or response.status != 200
                    or normalized_html(response.read()) != normalized_html(expected)):
                raise ValueError(f"The production page does not match the selected revision: {url}")

    verified = sorted(updated)
    for url in removed:
        try:
            with urlopen(url, timeout=12) as response:
                if response.url != url:
                    verified.append(url)
                else:
                    print(f"Skipped sitemap removal because the page still resolves at {url}")
        except HTTPError as error:
            if error.code not in {404, 410}:
                raise
            verified.append(url)
    return key, verified


def notify(key, urls):
    for start in range(0, len(urls), 10_000):
        payload = {"host": HOST, "key": key, "keyLocation": KEY_URL, "urlList": urls[start:start + 10_000]}
        request = Request(ENDPOINT, data=json.dumps(payload).encode(),
                          headers={"Content-Type": "application/json; charset=utf-8"}, method="POST")
        with urlopen(request, timeout=30) as response:
            if response.status not in {200, 202}:
                raise ValueError(f"Unexpected IndexNow response: HTTP {response.status}")
            print(f"IndexNow HTTP {response.status} for {len(payload['urlList'])} URLs")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--before", required=True, help="Previous production commit SHA")
    parser.add_argument("--after", required=True, help="Current production commit SHA")
    parser.add_argument("--submit", action="store_true", help="Check production and notify IndexNow")
    args = parser.parse_args()
    before = resolve_commit(args.before)
    after = resolve_commit(args.after)
    updated, removed = deploy_changes(before, after)
    for url in sorted(updated):
        print(f"Added or updated: {url}")
    for url in removed:
        print(f"Removed from sitemap: {url}")
    if not updated and not removed:
        print("No canonical page changes to submit.")
    elif args.submit:
        key, urls = confirm_production(after, updated, removed)
        notify(key, urls)
    else:
        print("Dry run. No network requests made.")


if __name__ == "__main__":
    try:
        main()
    except (ElementTree.ParseError, subprocess.CalledProcessError, URLError, ValueError) as error:
        sys.exit(f"IndexNow: {error}")
