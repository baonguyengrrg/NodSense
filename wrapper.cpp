#include <pybind11/pybind11.h>
#include <pybind11/stl.h> // Bắt buộc phải có để map mảng Python [f1, f2] sang std::vector C++
#include "Architecture.cpp"

namespace py = pybind11;

PYBIND11_MODULE(nodsense_engine, m) {
    m.doc() = "NodSense C++ Core Engine";

    // Liên kết class Layers trong C++ thành class Layers trong Python
    py::class_<Layers>(m, "Layers")
        .def(py::init<>())
        .def("addLayer", &Layers::addLayer, "Thêm một layer vào mạng")
        .def("loadModel", &Layers::loadModel, "Load trọng số từ file .bin")
        .def("forward", &Layers::forward, "Chạy suy luận lấy điểm số");
}