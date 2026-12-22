#!/usr/bin/env python3
"""The static server for the page tests: python3 -m http.server with a longer listen queue and connections kept open.

    python3 resources/tests/serve.py 8765               # the repository, on 127.0.0.1:8765
    python3 resources/tests/serve.py 8765 --bind 0.0.0.0 --directory some/folder

The standard library's server listens with a queue of five connections. A page
that loads a few dozen scripts and modules at once opens more connections than
that at the same moment, and with the macOS and Chrome of late 2026 those past
the queue are lost: a module that never arrives makes the page's script fail to
load, and a browser test fails at its first step, or at random later on ("script
failed to load", "No handler registered"). With a queue of 256 (which the system
may hold lower: 128 on macOS) they all arrive.

The standard library's server also answers in HTTP/1.0, which is a connection
made and closed for every file. A page of a few hundred modules, loaded with the
browser's cache off as the page tests load it, is then that many connections
inside a second, and a test that opens the page eight times some thousands of
them; where they come that thick, some are not taken up for a second or more
and some never, the browser gives the request up (net::ERR_CONNECTION_TIMED_OUT),
and a page without one of its modules never starts. This server answers in
HTTP/1.1 and keeps a connection open for the next request, so that a browser
loads a page over the six connections it allows itself to one place. Asked for
12,000 small files, six at a time, on an Apple M1 Max busy with other work: a
connection each took 104 s, 202 of the requests over a second and 29 of them
lost; over connections kept open, 4.6 s, none over a second and none lost. A
client that speaks HTTP/1.0, or that asks for the connection to be closed, has
it closed after its answer as before, and a path that is not there closes it.

Otherwise it is that server: the same request handler and log lines, a thread
for each connection. It binds 127.0.0.1 unless --bind says otherwise (python3 -m
http.server binds every interface, which shares the repository and its local/
folders with the network), and serves the repository it is in unless
--directory names another folder. A client that goes away mid-answer (a test
that navigates on) is not logged as an error.
"""
import argparse
import functools
import http.server
import os
import socket
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


class Server(http.server.ThreadingHTTPServer):
    """http.server's threading server, with a longer listen queue and no traceback for a client gone."""
    request_queue_size = 256
    daemon_threads = True

    def handle_error(self, request, client_address):
        if isinstance(sys.exc_info()[1], (BrokenPipeError, ConnectionResetError)):
            return
        super().handle_error(request, client_address)


class Handler(http.server.SimpleHTTPRequestHandler):
    """http.server's handler of files, answering in HTTP/1.1: the connection stays open for the next request.

    Everything it sends says how long it is (a file, a folder's list, a folder sent on to its slash, an
    error) or has no body (not changed since), which is what a client needs to know where one answer ends.
    """
    protocol_version = 'HTTP/1.1'


def main():
    """Serve until interrupted."""
    ap = argparse.ArgumentParser(description=__doc__.split('\n', 1)[0])
    ap.add_argument('port', nargs='?', type=int, default=8000)
    ap.add_argument('--bind', '-b', default='127.0.0.1', metavar='ADDRESS')
    ap.add_argument('--directory', '-d', default=ROOT)
    a = ap.parse_args()
    family, _, _, _, address = socket.getaddrinfo(
        a.bind, a.port, type=socket.SOCK_STREAM, flags=socket.AI_PASSIVE)[0]
    Server.address_family = family
    handler = functools.partial(Handler, directory=a.directory)
    with Server(address, handler) as httpd:
        host, port = httpd.socket.getsockname()[:2]
        url_host = f'[{host}]' if ':' in host else host
        print(f'Serving HTTP on {host} port {port} (http://{url_host}:{port}/) ...', flush=True)
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print('\nKeyboard interrupt received, exiting.')


if __name__ == '__main__':
    main()
