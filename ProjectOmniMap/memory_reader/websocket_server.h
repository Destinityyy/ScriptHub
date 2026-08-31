#pragma once

#include <string>
#include <memory>
#include <set>
#include <mutex>
#include <iostream>

#include "ixwebsocket/IXWebSocketServer.h"
#include "ixwebsocket/IXWebSocket.h"

class WebSocketServer {
public:
    WebSocketServer(int port) : _port(port) {}

    bool start() {
        _server = std::make_unique<ix::WebSocketServer>(_port, "0.0.0.0");

        _server->setOnClientMessageCallback(
            [this](std::shared_ptr<ix::ConnectionState> connectionState, 
                   ix::WebSocket& webSocket, 
                   const ix::WebSocketMessagePtr& msg) {
            if (msg->type == ix::WebSocketMessageType::Open) {
                std::cout << "New connection" << std::endl;
                std::lock_guard<std::mutex> lock(_clientsMutex);
                // We store a way to send messages to this client
                // For IXWebSocket server, we can use the webSocket reference in the callback
                // but for broadcasting we need a different approach or keep track of something else.
                // However, IXWebSocket server's broadcast is easier.
            } else if (msg->type == ix::WebSocketMessageType::Close) {
                std::cout << "Connection closed" << std::endl;
            } else if (msg->type == ix::WebSocketMessageType::Error) {
                std::cerr << "WebSocket Error: " << msg->errorInfo.reason << std::endl;
            }
        });

        auto res = _server->listen();
        if (!res.first) {
            std::cerr << "Failed to listen on port " << _port << ": " << res.second << std::endl;
            return false;
        }

        _server->start();
        std::cout << "WebSocket server started on port " << _port << std::endl;
        return true;
    }

    void stop() {
        if (_server) {
            _server->stop();
            std::cout << "WebSocket server stopped." << std::endl;
        }
    }

    void broadcast(const std::string& message) {
        if (_server) {
            for (auto&& client : _server->getClients()) {
                client->send(message);
            }
        }
    }

    bool isRunning() const {
        return _server != nullptr;
    }

public:
    int _port;
    std::unique_ptr<ix::WebSocketServer> _server;
    std::mutex _clientsMutex;
};
