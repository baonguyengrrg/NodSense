#include <iostream>
#include <vector>
#include <cmath>
#include <random>
#include <fstream>

class OptimizedLayer {
public:
    int n_in, n_out;
    std::vector<double> weights, biases, activations, weight_gradients, bias_gradients, last_input;

    OptimizedLayer(int in, int out) : n_in(in), n_out(out) {
        weights.resize(n_in * n_out);
        biases.resize(n_out, 0.0);
        activations.resize(n_out, 0.0);
        weight_gradients.resize(n_in * n_out, 0.0);
        bias_gradients.resize(n_out, 0.0);
        last_input.resize(n_in, 0.0);
        
        std::random_device rd;
        std::mt19937 gen(rd());
        double limit = std::sqrt(6.0 / (n_in + n_out));
        std::uniform_real_distribution<double> dist(-limit, limit);
        for (double& w : weights) w = dist(gen);
    }

    double sigmoid(double x) { return 1.0 / (1.0 + std::exp(-x)); }
    double sigmoid_derivative(double out) { return out * (1.0 - out); }

    void forward(const std::vector<double>& input) {
        last_input = input;
        for (int j = 0; j < n_out; ++j) {
            double sum = biases[j];
            for (int i = 0; i < n_in; ++i) sum += input[i] * weights[j * n_in + i];
            activations[j] = sigmoid(sum);
        }
    }

    std::vector<double> backward(const std::vector<double>& error) {
        std::vector<double> delta(n_out);
        for (int j = 0; j < n_out; ++j) delta[j] = error[j] * sigmoid_derivative(activations[j]);
        for (int j = 0; j < n_out; ++j) {
            bias_gradients[j] = delta[j];
            for (int i = 0; i < n_in; ++i) weight_gradients[j * n_in + i] = delta[j] * last_input[i];
        }
        std::vector<double> prev_err(n_in, 0.0);
        for (int i = 0; i < n_in; ++i)
            for (int j = 0; j < n_out; ++j) prev_err[i] += delta[j] * weights[j * n_in + i];
        return prev_err;
    }

    void updateWeights(double lr) {
        for (size_t i = 0; i < weights.size(); ++i) weights[i] -= lr * weight_gradients[i];
        for (size_t j = 0; j < biases.size(); ++j) biases[j] -= lr * bias_gradients[j];
    }
};

class Layers {
public:
    std::vector<OptimizedLayer> layers;
    void addLayer(int in, int out) { layers.emplace_back(in, out); }
    std::vector<double> forward(std::vector<double> input) {
        for (auto& l : layers) { l.forward(input); input = l.activations; }
        return input;
    }
    void backward(const std::vector<double>& target) {
        int last = layers.size() - 1;
        std::vector<double> err(layers[last].n_out);
        for (int i = 0; i < layers[last].n_out; ++i) err[i] = layers[last].activations[i] - target[i];
        for (int i = last; i >= 0; --i) err = layers[i].backward(err);
    }
    void updateWeights(double lr) { for (auto& l : layers) l.updateWeights(lr); }
    void saveModel(const std::string& fn) {
        std::ofstream f(fn, std::ios::binary);
        for (auto& l : layers) {
            f.write((char*)l.weights.data(), l.weights.size() * sizeof(double));
            f.write((char*)l.biases.data(), l.biases.size() * sizeof(double));
        }
    }
    void loadModel(const std::string& fn) {
        std::ifstream f(fn, std::ios::binary);
        for (auto& l : layers) {
            f.read((char*)l.weights.data(), l.weights.size() * sizeof(double));
            f.read((char*)l.biases.data(), l.biases.size() * sizeof(double));
        }
    }
};

bool loadTrainingData(const std::string& fn, std::vector<std::vector<double>>& in, std::vector<std::vector<double>>& tgt) {
    std::ifstream f(fn); if (!f.is_open()) return false;
    double f1, f2, t;
    while (f >> f1 >> f2 >> t) { in.push_back({f1, f2}); tgt.push_back({t}); }
    return true;
}