#!/usr/bin/env node
'use strict';

/*
 * 关中漫游册 · 零依赖本地静态服务器
 * 用法：node server.js [--port 4173] [--host 127.0.0.1] [--open]
 */

var http = require('http');
var fs = require('fs');
var path = require('path');
var url = require('url');
var childProcess = require('child_process');

var ROOT = __dirname;
var args = process.argv.slice(2);
var port = Number(process.env.PORT) || 4173;
var host = process.env.HOST || '127.0.0.1';
var shouldOpen = false;

for (var i = 0; i < args.length; i += 1) {
  var arg = args[i];
  if (arg === '--help') {
    console.log('关中漫游册 · 本地静态服务器');
    console.log('');
    console.log('用法：node server.js [选项]');
    console.log('  --port 4173        指定端口（默认 4173，也可用环境变量 PORT）');
    console.log('  --host 127.0.0.1   指定监听地址（默认 127.0.0.1；局域网访问可用 0.0.0.0）');
    console.log('  --open             启动后自动打开浏览器');
    console.log('  --help             显示本帮助');
    process.exit(0);
  } else if (arg === '--open' || arg === '-o') {
    shouldOpen = true;
  } else if (arg === '--port') {
    port = Number(args[i + 1]);
    i += 1;
  } else if (arg.indexOf('--port=') === 0) {
    port = Number(arg.slice('--port='.length));
  } else if (arg === '--host') {
    host = args[i + 1];
    i += 1;
  } else if (arg.indexOf('--host=') === 0) {
    host = arg.slice('--host='.length);
  } else {
    console.error('未知参数：' + arg + '（使用 --help 查看用法）');
    process.exit(1);
  }
}

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error('端口无效：' + port + '。请使用 1–65535 之间的整数。');
  process.exit(1);
}
if (!host) host = '127.0.0.1';

var MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8'
};

function sendText(res, status, text) {
  var body = Buffer.from(String(text), 'utf8');
  res.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(body);
}

function resolveRequestPath(requestUrl) {
  var parsed = url.parse(requestUrl);
  var pathname;
  try {
    pathname = decodeURIComponent(parsed.pathname || '/');
  } catch (e) {
    return null;
  }
  if (pathname.indexOf('\0') !== -1) return null;
  if (pathname === '/' || pathname === '') pathname = '/index.html';
  var relative = pathname.replace(/^\/+/, '').split('/').join(path.sep);
  var resolved = path.resolve(ROOT, relative);
  var rootPrefix = path.resolve(ROOT) + path.sep;
  if (resolved !== path.resolve(ROOT) && resolved.indexOf(rootPrefix) !== 0) return null;
  return resolved;
}

var server = http.createServer(function (req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, {
      'Allow': 'GET, HEAD',
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store'
    });
    res.end('Method Not Allowed');
    return;
  }

  var filePath = resolveRequestPath(req.url);
  if (!filePath) {
    sendText(res, 400, 'Bad Request');
    return;
  }

  fs.stat(filePath, function (err, stat) {
    if (err || !stat.isFile()) {
      sendText(res, 404, '404 · 没有找到这个文件');
      return;
    }
    var ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': stat.size,
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      'Pragma': 'no-cache',
      'Expires': '0',
      'X-Content-Type-Options': 'nosniff'
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    var stream = fs.createReadStream(filePath);
    stream.on('error', function () {
      if (!res.headersSent) sendText(res, 500, '读取文件失败');
      else res.destroy();
    });
    stream.pipe(res);
  });
});

function openBrowser(target) {
  var child;
  try {
    if (process.platform === 'win32') {
      child = childProcess.spawn('cmd', ['/c', 'start', '', target], { detached: true, stdio: 'ignore' });
    } else if (process.platform === 'darwin') {
      child = childProcess.spawn('open', [target], { detached: true, stdio: 'ignore' });
    } else {
      child = childProcess.spawn('xdg-open', [target], { detached: true, stdio: 'ignore' });
    }
    if (child && child.unref) child.unref();
  } catch (e) {
    console.log('未能自动打开浏览器，请手动访问上面的地址。');
  }
}

server.on('error', function (err) {
  if (err && err.code === 'EADDRINUSE') {
    console.error('端口 ' + port + ' 已被占用。请关闭占用它的程序，或用 --port 换一个端口。');
  } else if (err && err.code === 'EACCES') {
    console.error('没有权限监听端口 ' + port + '，请换用 1024 以上的端口。');
  } else {
    console.error('服务器启动失败：' + (err && err.message ? err.message : err));
  }
  process.exit(1);
});

server.listen(port, host, function () {
  var displayHost = host === '0.0.0.0' ? 'localhost' : host;
  var target = 'http://' + displayHost + ':' + port + '/';
  console.log('');
  console.log('  关中漫游册 · 本地手帖服务已启动');
  console.log('  ' + target);
  if (host === '0.0.0.0') {
    console.log('  已监听所有网卡，手机可用同一局域网的电脑 IP 访问。');
  }
  console.log('  按 Ctrl+C 停止。');
  console.log('');
  if (shouldOpen) openBrowser(target);
});
