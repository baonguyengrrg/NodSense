#include "Architecture.cpp"
#include <iostream>
int main() {
    Layers net;
    net.addLayer(2, 4);
    net.addLayer(4, 1);
    
    std::vector<std::vector<double>> inputs, targets;
    
    if (!loadTrainingData("training_data.txt", inputs, targets)) {
        std::cerr << "Loi: Khong tim thay training_data.txt" << std::endl;
        return 1;
    }
    
    double learning_rate = 0.5;
    for (int epoch = 0; epoch < 1000; ++epoch) {
        for (size_t i = 0; i < inputs.size(); ++i) {
            net.forward(inputs[i]);
            net.backward(targets[i]);
            net.updateWeights(learning_rate);
        }
    }
    
    net.saveModel("nodsense.bin");
    std::cout << "Da xuat ra file nodsense.bin" << std::endl;
    return 0;
}