#include <pybind11/pybind11.h>
#include <pybind11/stl.h>
#include "Architecture.cpp"

namespace py = pybind11;

PYBIND11_MODULE(nodsense_engine, m) {
    py::class_<Layers>(m, "Layers")
        .def(py::init<>())
        .def("addLayer", &Layers::addLayer)
        .def("forward", &Layers::forward)
        .def("loadModel", &Layers::loadModel)
        .def("saveModel", &Layers::saveModel);
}